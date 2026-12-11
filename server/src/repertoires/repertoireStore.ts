import fs from "node:fs";
import path from "node:path";
import {
  PieceColor,
  RepertoireCourseFull,
  RepertoireCourseMeta,
  RepertoireCourseSummary,
  RepertoirePositionProgress,
  computeRepertoireStats,
  countTreeLines,
  extractTrainingPositions,
  mergePgnTextsIntoTree,
  parsePgnGame,
  serializeRepertoireTreeToPgn,
} from "@basychess/shared";

interface StoredProgressFile {
  byCourse: Record<string, Record<string, RepertoirePositionProgress>>;
}

export class RepertoireStore {
  private readonly dir: string;
  private readonly indexPath: string;
  private readonly progressPath: string;

  constructor(dataDir: string) {
    this.dir = path.join(dataDir, "repertoires");
    this.indexPath = path.join(this.dir, "courses.json");
    this.progressPath = path.join(this.dir, "progress.json");
    fs.mkdirSync(this.dir, { recursive: true });
  }

  private loadMetas(): RepertoireCourseMeta[] {
    try {
      if (!fs.existsSync(this.indexPath)) return [];
      const raw = JSON.parse(fs.readFileSync(this.indexPath, "utf8"));
      return Array.isArray(raw) ? raw : [];
    } catch {
      return [];
    }
  }

  private saveMetas(metas: RepertoireCourseMeta[]): void {
    fs.mkdirSync(this.dir, { recursive: true });
    fs.writeFileSync(this.indexPath, JSON.stringify(metas, null, 2), "utf8");
  }

  private loadAllProgress(): StoredProgressFile {
    try {
      if (!fs.existsSync(this.progressPath)) return { byCourse: {} };
      const raw = JSON.parse(fs.readFileSync(this.progressPath, "utf8"));
      return raw && typeof raw === "object" && raw.byCourse ? raw : { byCourse: {} };
    } catch {
      return { byCourse: {} };
    }
  }

  private saveAllProgress(data: StoredProgressFile): void {
    fs.mkdirSync(this.dir, { recursive: true });
    fs.writeFileSync(this.progressPath, JSON.stringify(data, null, 2), "utf8");
  }

  private pgnFileFor(id: string): string {
    return path.join(this.dir, `${id}.pgn`);
  }

  private buildSummary(
    meta: RepertoireCourseMeta,
    progressMap: Record<string, RepertoirePositionProgress>
  ): RepertoireCourseSummary {
    let pgn = "";
    try {
      pgn = fs.readFileSync(this.pgnFileFor(meta.id), "utf8");
    } catch {}
    let positionsCount = meta.positionCount;
    let stats = {
      total: positionsCount,
      newCount: positionsCount,
      learningCount: 0,
      masteredCount: 0,
      dueCount: positionsCount,
      weakCount: 0,
      masteryPct: 0,
    };
    if (pgn.trim()) {
      try {
        const parsed = parsePgnGame(pgn);
        const positions = extractTrainingPositions(parsed.root, meta.color);
        stats = computeRepertoireStats(positions, progressMap);
        positionsCount = positions.length;
      } catch {}
    }
    return {
      ...meta,
      positionCount: positionsCount,
      stats,
    };
  }

  public listCourses(): RepertoireCourseSummary[] {
    const metas = this.loadMetas();
    const prog = this.loadAllProgress();
    return metas
      .map((m) => this.buildSummary(m, prog.byCourse[m.id] || {}))
      .sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));
  }

  public getCourse(id: string): RepertoireCourseFull | null {
    const metas = this.loadMetas();
    const meta = metas.find((m) => m.id === id);
    if (!meta) return null;
    const prog = this.loadAllProgress();
    const progressMap = prog.byCourse[id] || {};
    const pgn = fs.existsSync(this.pgnFileFor(id))
      ? fs.readFileSync(this.pgnFileFor(id), "utf8")
      : "";
    const summary = this.buildSummary(meta, progressMap);
    return {
      ...summary,
      pgn,
      progress: progressMap,
    };
  }

  public createCourse(params: {
    name: string;
    color: PieceColor;
    description?: string;
    pgnText: string;
    source?: string;
  }): RepertoireCourseFull {
    const name = params.name.trim();
    if (!name) throw new Error("Informe um nome para o repertório de abertura.");
    const color: PieceColor = params.color === "b" ? "b" : "w";

    const { root, gamesMerged } = mergePgnTextsIntoTree([params.pgnText]);
    if (root.children.length === 0) {
      throw new Error("Nenhum lance válido foi encontrado no PGN informado.");
    }

    const id = `rep_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const now = new Date().toISOString();
    const serializedPgn = serializeRepertoireTreeToPgn(name, color, root);
    const positions = extractTrainingPositions(root, color);
    const lineCount = countTreeLines(root);

    fs.writeFileSync(this.pgnFileFor(id), serializedPgn, "utf8");

    const meta: RepertoireCourseMeta = {
      id,
      name,
      color,
      description: (params.description || "").trim() || `${gamesMerged} linha(s) importada(s)`,
      source: params.source || "manual",
      lineCount,
      positionCount: positions.length,
      createdAt: now,
      updatedAt: now,
    };

    const metas = this.loadMetas();
    metas.push(meta);
    this.saveMetas(metas);

    return this.getCourse(id)!;
  }

  public mergePgnIntoCourse(id: string, pgnText: string): { course: RepertoireCourseFull; gamesMerged: number } {
    const metas = this.loadMetas();
    const idx = metas.findIndex((m) => m.id === id);
    if (idx === -1) throw new Error("Repertório não encontrado.");

    const meta = metas[idx];
    const existingPgn = fs.existsSync(this.pgnFileFor(id))
      ? fs.readFileSync(this.pgnFileFor(id), "utf8")
      : "";
    const baseRoot = existingPgn.trim() ? parsePgnGame(existingPgn).root : undefined;
    const { root, gamesMerged } = mergePgnTextsIntoTree([pgnText], baseRoot);
    if (gamesMerged === 0) {
      throw new Error("Nenhuma partida/linha válida encontrada no PGN para mesclar.");
    }

    const serializedPgn = serializeRepertoireTreeToPgn(meta.name, meta.color, root);
    fs.writeFileSync(this.pgnFileFor(id), serializedPgn, "utf8");

    const positions = extractTrainingPositions(root, meta.color);
    metas[idx] = {
      ...meta,
      lineCount: countTreeLines(root),
      positionCount: positions.length,
      updatedAt: new Date().toISOString(),
    };
    this.saveMetas(metas);

    return { course: this.getCourse(id)!, gamesMerged };
  }

  public updateProgress(
    id: string,
    updates: Record<string, RepertoirePositionProgress>
  ): RepertoireCourseFull {
    const metas = this.loadMetas();
    const idx = metas.findIndex((m) => m.id === id);
    if (idx === -1) throw new Error("Repertório não encontrado.");

    const allProg = this.loadAllProgress();
    const current = allProg.byCourse[id] || {};
    allProg.byCourse[id] = { ...current, ...updates };
    this.saveAllProgress(allProg);

    metas[idx].updatedAt = new Date().toISOString();
    this.saveMetas(metas);
    return this.getCourse(id)!;
  }

  public resetProgress(id: string): RepertoireCourseFull {
    const metas = this.loadMetas();
    const idx = metas.findIndex((m) => m.id === id);
    if (idx === -1) throw new Error("Repertório não encontrado.");

    const allProg = this.loadAllProgress();
    allProg.byCourse[id] = {};
    this.saveAllProgress(allProg);

    metas[idx].updatedAt = new Date().toISOString();
    this.saveMetas(metas);
    return this.getCourse(id)!;
  }

  public deleteCourse(id: string): boolean {
    const metas = this.loadMetas();
    const next = metas.filter((m) => m.id !== id);
    if (next.length === metas.length) return false;
    this.saveMetas(next);

    try {
      if (fs.existsSync(this.pgnFileFor(id))) fs.unlinkSync(this.pgnFileFor(id));
    } catch {}

    const allProg = this.loadAllProgress();
    if (allProg.byCourse[id]) {
      delete allProg.byCourse[id];
      this.saveAllProgress(allProg);
    }
    return true;
  }
}
