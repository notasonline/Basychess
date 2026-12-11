import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import AdmZip from "adm-zip";
import type {
  PublicCatalogBroadcast,
  PublicCatalogExternalMegaBase,
  PublicCatalogLegend,
  PublicCatalogLichessEliteMonth,
  PublicCatalogResponse,
  PublicDownloadJobStatus,
  PublicDownloadRequest,
} from "@basychess/shared";
import { CppCoreClient } from "../db/cppCoreClient.js";

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

// All 31 URLs verified live (HTTP 200) on pgnmentor.com/players/*.zip
export const VERIFIED_LEGENDS: PublicCatalogLegend[] = [
  { id: "Carlsen", name: "Magnus Carlsen", title: "16º Campeão Mundial", era: "2001–Atual", sizeKb: 1806, url: "https://www.pgnmentor.com/players/Carlsen.zip", description: "Coleção completa de partidas clássicas, rápidas e torneios de Magnus Carlsen." },
  { id: "Gukesh", name: "Gukesh Dommaraju", title: "18º Campeão Mundial", era: "2015–Atual", sizeKb: 558, url: "https://www.pgnmentor.com/players/Gukesh.zip", description: "Partidas do campeão mundial mais jovem da história do xadrez." },
  { id: "Ding", name: "Ding Liren", title: "17º Campeão Mundial", era: "2004–Atual", sizeKb: 499, url: "https://www.pgnmentor.com/players/Ding.zip", description: "Coleção de partidas de torneios e matches mundiais de Ding Liren." },
  { id: "Kasparov", name: "Garry Kasparov", title: "13º Campeão Mundial", era: "1975–2005", sizeKb: 397, url: "https://www.pgnmentor.com/players/Kasparov.zip", description: "Partidas completas do maior atacante e campeão dos anos 80/90." },
  { id: "Fischer", name: "Bobby Fischer", title: "11º Campeão Mundial", era: "1955–1992", sizeKb: 164, url: "https://www.pgnmentor.com/players/Fischer.zip", description: "Todas as partidas clássicas de Robert James Fischer, incluindo Reykjavik 1972." },
  { id: "Tal", name: "Mikhail Tal", title: "8º Campeão Mundial", era: "1949–1992", sizeKb: 429, url: "https://www.pgnmentor.com/players/Tal.zip", description: "O Mago de Riga — sacrifícios lendários e ataques combinativos." },
  { id: "Karpov", name: "Anatoly Karpov", title: "12º Campeão Mundial", era: "1961–2010", sizeKb: 713, url: "https://www.pgnmentor.com/players/Karpov.zip", description: "Obra-prima de xadrez posicional, profilaxia e técnica em finais." },
  { id: "Capablanca", name: "José Raúl Capablanca", title: "3º Campeão Mundial", era: "1901–1942", sizeKb: 111, url: "https://www.pgnmentor.com/players/Capablanca.zip", description: "Clareza posicional e finais lendários da Máquina de Xadrez." },
  { id: "Alekhine", name: "Alexander Alekhine", title: "4º Campeão Mundial", era: "1907–1946", sizeKb: 325, url: "https://www.pgnmentor.com/players/Alekhine.zip", description: "Combinações profundas e preparo agressivo de aberturas." },
  { id: "Botvinnik", name: "Mikhail Botvinnik", title: "6º Campeão Mundial", era: "1925–1970", sizeKb: 181, url: "https://www.pgnmentor.com/players/Botvinnik.zip", description: "O patriarca da escola soviética: estratégia e preparação científica." },
  { id: "Anand", name: "Viswanathan Anand", title: "15º Campeão Mundial", era: "1984–Atual", sizeKb: 849, url: "https://www.pgnmentor.com/players/Anand.zip", description: "Tigre de Madras — partidas clássicas e matches pelo título mundial." },
  { id: "Kramnik", name: "Vladimir Kramnik", title: "14º Campeão Mundial", era: "1987–2019", sizeKb: 921, url: "https://www.pgnmentor.com/players/Kramnik.zip", description: "Mestre da solidez posicional, Defesa Berlim e Catalã." },
  { id: "Petrosian", name: "Tigran Petrosian", title: "9º Campeão Mundial", era: "1945–1984", sizeKb: 329, url: "https://www.pgnmentor.com/players/Petrosian.zip", description: "O Tigre de Ferro — defesa impenetrável e sacrifícios de qualidade." },
  { id: "Spassky", name: "Boris Spassky", title: "10º Campeão Mundial", era: "1949–2009", sizeKb: 372, url: "https://www.pgnmentor.com/players/Spassky.zip", description: "Estilo universal clássico, famoso pelo Gambito do Rei e ataques diretos." },
  { id: "Smyslov", name: "Vasily Smyslov", title: "7º Campeão Mundial", era: "1936–2001", sizeKb: 495, url: "https://www.pgnmentor.com/players/Smyslov.zip", description: "Harmonia posicional e maestria técnica em finais de torre." },
  { id: "Lasker", name: "Emanuel Lasker", title: "2º Campeão Mundial", era: "1889–1936", sizeKb: 170, url: "https://www.pgnmentor.com/players/Lasker.zip", description: "27 anos como campeão mundial — luta prática e psicologia no tabuleiro." },
  { id: "Steinitz", name: "Wilhelm Steinitz", title: "1º Campeão Mundial", era: "1859–1899", sizeKb: 111, url: "https://www.pgnmentor.com/players/Steinitz.zip", description: "Pai do xadrez posicional moderno." },
  { id: "Euwe", name: "Max Euwe", title: "5º Campeão Mundial", era: "1919–1962", sizeKb: 206, url: "https://www.pgnmentor.com/players/Euwe.zip", description: "Lógica estratégica e rigor teórico clássico." },
  { id: "Morphy", name: "Paul Morphy", title: "Lenda Histórica", era: "1849–1869", sizeKb: 33, url: "https://www.pgnmentor.com/players/Morphy.zip", description: "O gênio romântico do desenvolvimento rápido e ataques ao rei." },
  { id: "PolgarJ", name: "Judit Polgar", title: "Top 10 Mundial (GM)", era: "1986–2014", sizeKb: 399, url: "https://www.pgnmentor.com/players/PolgarJ.zip", description: "A maior jogadora de xadrez da história — estilo tático explosivo." },
  { id: "Nakamura", name: "Hikaru Nakamura", title: "Super GM", era: "1998–Atual", sizeKb: 2480, url: "https://www.pgnmentor.com/players/Nakamura.zip", description: "Coleção extensa de clássicas, rápidas e super-torneios de Nakamura." },
  { id: "Caruana", name: "Fabiano Caruana", title: "Super GM", era: "2002–Atual", sizeKb: 1584, url: "https://www.pgnmentor.com/players/Caruana.zip", description: "Preparação teórica de elite e cálculo profundo em super-torneios." },
  { id: "Nepomniachtchi", name: "Ian Nepomniachtchi", title: "Bicampeão de Candidatos", era: "2001–Atual", sizeKb: 1200, url: "https://www.pgnmentor.com/players/Nepomniachtchi.zip", description: "Xadrez dinâmico e veloz em torneios de elite e matches mundiais." },
  { id: "Firouzja", name: "Alireza Firouzja", title: "Super GM", era: "2013–Atual", sizeKb: 1220, url: "https://www.pgnmentor.com/players/Firouzja.zip", description: "Criatividade moderna e iniciativa agressiva da nova geração." },
  { id: "Korchnoi", name: "Viktor Korchnoi", title: "Lenda (GM)", era: "1946–2011", sizeKb: 949, url: "https://www.pgnmentor.com/players/Korchnoi.zip", description: "Incansável lutador contra-atacante de mais de 60 anos de carreira." },
  { id: "Ivanchuk", name: "Vasyl Ivanchuk", title: "Lenda (GM)", era: "1985–Atual", sizeKb: 1109, url: "https://www.pgnmentor.com/players/Ivanchuk.zip", description: "Um dos gênios mais originais e criativos da era moderna." },
  { id: "Topalov", name: "Veselin Topalov", title: "Campeão FIDE 2005", era: "1988–Atual", sizeKb: 573, url: "https://www.pgnmentor.com/players/Topalov.zip", description: "Estilo agressivo, sacrifícios de qualidade e luta sem concessões." },
  { id: "Keres", name: "Paul Keres", title: "Lenda (GM)", era: "1930–1975", sizeKb: 296, url: "https://www.pgnmentor.com/players/Keres.zip", description: "Elegância tática e ataques clássicos." },
  { id: "Bronstein", name: "David Bronstein", title: "Desafiante Mundial 1951", era: "1940–1997", sizeKb: 366, url: "https://www.pgnmentor.com/players/Bronstein.zip", description: "Imaginação pura e ideias pioneiras na Índia do Rei." },
  { id: "Rubinstein", name: "Akiba Rubinstein", title: "Lenda Posicional", era: "1903–1932", sizeKb: 160, url: "https://www.pgnmentor.com/players/Rubinstein.zip", description: "Mestre supremo de estratégia clássica e finais de torre." },
  { id: "Nimzowitsch", name: "Aron Nimzowitsch", title: "Pai do Hipermodernismo", era: "1904–1934", sizeKb: 106, url: "https://www.pgnmentor.com/players/Nimzowitsch.zip", description: "Autor de 'Meu Sistema' — bloqueio, profilaxia e controle indireto." },
];

export const EXTERNAL_MEGABASES: PublicCatalogExternalMegaBase[] = [
  {
    id: "lumbras-gigabase",
    name: "Lumbra's Gigabase (OTB e Online em PGN)",
    gamesLabel: "5,5M – 10M+ partidas",
    sizeLabel: "2 GB – 5 GB (PGN)",
    description:
      "A maior MegaBase gratuita e atualizada regularmente em PGN, com partidas presenciais (OTB) limpas, sem duplicatas e com nomes padronizados. Baixe o PGN no site oficial e importe em 1 clique no BasyChess.",
    url: "https://lumbrasgigabase.com/en/download-in-pgn-format-en/",
  },
  {
    id: "caissabase",
    name: "Caissabase (OTB Clássica)",
    gamesLabel: "5M+ partidas OTB",
    sizeLabel: "~1,2 GB",
    description:
      "Clássica coleção gratuita de partidas presenciais de torneios de mestres e GMs de todo o mundo (compatível com importação PGN/ZIP).",
    url: "https://caissabase.co.uk/",
  },
  {
    id: "twic-archive",
    name: "Arquivo Completo The Week in Chess (TWIC)",
    gamesLabel: "Todas as semanas desde 1994",
    sizeLabel: "2 – 4 MB por semana",
    description:
      "Site oficial do TWIC com boletins completos, cobertura editorial de torneios e edições históricas desde o número 1.",
    url: "https://theweekinchess.com/twic",
  },
];

interface CachedCatalog {
  fetchedAt: number;
  twicLatest: number;
  twicRecent: number[];
  lichessEliteMonths: PublicCatalogLichessEliteMonth[];
  broadcasts: PublicCatalogBroadcast[];
}

let catalogCache: CachedCatalog | null = null;
const CACHE_TTL_MS = 15 * 60 * 1000;

interface ActiveJobRecord {
  status: PublicDownloadJobStatus;
  controller: AbortController;
}

const activeJobs = new Map<string, ActiveJobRecord>();

async function fetchTwicLatest(): Promise<{ latest: number; recent: number[] }> {
  try {
    const res = await fetch("https://theweekinchess.com/twic", {
      headers: {
        "User-Agent": BROWSER_UA,
        Accept: "text/html,application/xhtml+xml,*/*;q=0.8",
      },
      signal: AbortSignal.timeout(9000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const html = await res.text();
    const set = new Set<number>();
    const re = /twic(\d{4})g\.zip/gi;
    let m: RegExpExecArray | null;
    while ((m = re.exec(html)) !== null) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n >= 920) set.add(n);
    }
    const sorted = Array.from(set).sort((a, b) => b - a);
    if (sorted.length > 0) {
      return { latest: sorted[0], recent: sorted.slice(0, 12) };
    }
  } catch {
    // Fallback below
  }
  const fallbackLatest = 1674;
  return {
    latest: fallbackLatest,
    recent: Array.from({ length: 12 }, (_, i) => fallbackLatest - i),
  };
}

async function fetchLichessEliteMonths(): Promise<PublicCatalogLichessEliteMonth[]> {
  try {
    const res = await fetch("https://database.nikonoel.fr/", {
      headers: { "User-Agent": BROWSER_UA, Accept: "text/html,*/*" },
      signal: AbortSignal.timeout(9000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const html = await res.text();
    const seen = new Set<string>();
    const list: PublicCatalogLichessEliteMonth[] = [];
    const re = /lichess_elite_(\d{4}-\d{2})\.zip/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(html)) !== null) {
      const month = m[1];
      if (seen.has(month)) continue;
      seen.add(month);
      const fileName = `lichess_elite_${month}.zip`;
      list.push({
        month,
        fileName,
        url: `https://database.nikonoel.fr/${fileName}`,
      });
    }
    list.sort((a, b) => b.month.localeCompare(a.month));
    return list;
  } catch {
    return [];
  }
}

function parseBroadcastList(items: any[], ongoingFlag: boolean): PublicCatalogBroadcast[] {
  const out: PublicCatalogBroadcast[] = [];
  for (const item of items || []) {
    const tour = item?.tour || item;
    if (!tour?.id || !tour?.name) continue;
    const datesArr: number[] = Array.isArray(tour.dates) ? tour.dates : [];
    let dates: string | undefined;
    if (datesArr.length > 0 && Number.isFinite(datesArr[0])) {
      const d1 = new Date(datesArr[0]);
      dates = d1.toLocaleDateString("pt-BR");
    }
    out.push({
      id: String(tour.id),
      name: String(tour.name),
      description: tour.description ? String(tour.description) : undefined,
      ongoing: ongoingFlag,
      url: tour.url ? String(tour.url) : `https://lichess.org/broadcast/-/${tour.id}`,
      pgnUrl: `https://lichess.org/api/broadcast/${tour.id}.pgn`,
      dates,
    });
  }
  return out;
}

async function fetchTopBroadcasts(): Promise<PublicCatalogBroadcast[]> {
  try {
    const res = await fetch("https://lichess.org/api/broadcast/top?page=1", {
      headers: { "User-Agent": "BasyChess/1.1", Accept: "application/json" },
      signal: AbortSignal.timeout(9000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data: any = await res.json();
    const active = parseBroadcastList(data?.active || [], true);
    const past = parseBroadcastList(data?.past?.currentPageResults || [], false);
    return [...active, ...past].slice(0, 30);
  } catch {
    return [];
  }
}

export async function searchPublicBroadcasts(query: string): Promise<PublicCatalogBroadcast[]> {
  const q = query.trim();
  if (!q) {
    const cat = await getPublicCatalog();
    return cat.broadcasts;
  }
  try {
    const res = await fetch(
      `https://lichess.org/api/broadcast/search?q=${encodeURIComponent(q)}&page=1`,
      {
        headers: { "User-Agent": "BasyChess/1.1", Accept: "application/json" },
        signal: AbortSignal.timeout(9000),
      }
    );
    if (res.ok) {
      const data: any = await res.json();
      const rows = Array.isArray(data?.currentPageResults) ? data.currentPageResults : [];
      const parsed = parseBroadcastList(rows, false);
      if (parsed.length > 0) return parsed.slice(0, 30);
    }
  } catch {
    // fallback to local filter
  }
  const cat = await getPublicCatalog();
  const ql = q.toLowerCase();
  return cat.broadcasts.filter(
    (b) => b.name.toLowerCase().includes(ql) || (b.description || "").toLowerCase().includes(ql)
  );
}

export async function getPublicCatalog(forceRefresh = false): Promise<PublicCatalogResponse> {
  const now = Date.now();
  if (!forceRefresh && catalogCache && now - catalogCache.fetchedAt < CACHE_TTL_MS) {
    return {
      twic: {
        latestIssue: catalogCache.twicLatest,
        recentIssues: catalogCache.twicRecent,
        sourceUrl: "https://theweekinchess.com/twic",
      },
      legends: VERIFIED_LEGENDS,
      lichessEliteMonths: catalogCache.lichessEliteMonths,
      broadcasts: catalogCache.broadcasts,
      externalMegaBases: EXTERNAL_MEGABASES,
    };
  }

  const [twic, elite, broadcasts] = await Promise.all([
    fetchTwicLatest(),
    fetchLichessEliteMonths(),
    fetchTopBroadcasts(),
  ]);

  catalogCache = {
    fetchedAt: now,
    twicLatest: twic.latest,
    twicRecent: twic.recent,
    lichessEliteMonths: elite,
    broadcasts,
  };

  return {
    twic: {
      latestIssue: twic.latest,
      recentIssues: twic.recent,
      sourceUrl: "https://theweekinchess.com/twic",
    },
    legends: VERIFIED_LEGENDS,
    lichessEliteMonths: elite,
    broadcasts,
    externalMegaBases: EXTERNAL_MEGABASES,
  };
}

export function cleanupOrphanedPublicDownloads(dataDir: string): void {
  const root = path.join(dataDir, "tmp_public_dl");
  try {
    if (fs.existsSync(root)) {
      fs.rmSync(root, { recursive: true, force: true });
    }
  } catch {
    // Ignore cleanup errors on startup
  }
}

async function downloadFileWithProgress(
  url: string,
  destPath: string,
  signal: AbortSignal,
  onProgress: (downloaded: number, total: number) => void
): Promise<number> {
  const res = await fetch(url, {
    headers: {
      "User-Agent": BROWSER_UA,
      Accept: "*/*",
    },
    redirect: "follow",
    signal,
  });
  if (!res.ok) {
    throw new Error(`Falha no download (HTTP ${res.status}) em ${url}`);
  }
  const totalBytes = Number(res.headers.get("content-length") || 0);
  const body = res.body;
  if (!body) throw new Error("Resposta vazia do servidor remoto.");

  const out = fs.createWriteStream(destPath);
  const reader = body.getReader();
  let downloaded = 0;

  try {
    while (true) {
      if (signal.aborted) throw new Error("CANCELLED");
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        downloaded += value.byteLength;
        if (!out.write(Buffer.from(value))) {
          await new Promise<void>((resolve) => out.once("drain", resolve));
        }
        onProgress(downloaded, totalBytes);
      }
    }
    await new Promise<void>((resolve, reject) => {
      out.end(() => resolve());
      out.on("error", reject);
    });
    return downloaded;
  } catch (err) {
    try {
      out.destroy();
    } catch {}
    throw err;
  }
}

function extractZipToPgnFiles(zipPath: string, destDir: string): string[] {
  const zip = new AdmZip(zipPath);
  const pgnPaths: string[] = [];
  let idx = 0;
  for (const entry of zip.getEntries()) {
    if (entry.isDirectory) continue;
    const lower = entry.entryName.toLowerCase();
    if (lower.endsWith(".pgn")) {
      const outPath = path.join(destDir, `extracted_${idx++}.pgn`);
      fs.writeFileSync(outPath, entry.getData());
      pgnPaths.push(outPath);
    }
  }
  return pgnPaths;
}

export function getPublicDownloadJob(jobId: string): PublicDownloadJobStatus | null {
  return activeJobs.get(jobId)?.status || null;
}

export function cancelPublicDownloadJob(jobId: string, cppCore: CppCoreClient): boolean {
  const rec = activeJobs.get(jobId);
  if (!rec) return false;
  rec.controller.abort();
  rec.status.status = "cancelled";
  rec.status.stageText = "Download cancelado pelo usuário.";
  try {
    void cppCore.cancel();
  } catch {}
  return true;
}

export function startPublicDatabaseDownload(
  req: PublicDownloadRequest,
  dataDir: string,
  cppCore: CppCoreClient
): PublicDownloadJobStatus {
  const jobId = `pub_${Date.now().toString(36)}_${crypto.randomBytes(3).toString("hex")}`;
  const controller = new AbortController();

  // Build download task list [{ url, isZip, stepLabel }]
  const tasks: Array<{ url: string; isZip: boolean; stepLabel: string }> = [];
  let defaultDbName = req.newDatabaseName?.trim() || req.label || "Base Pública";
  let defaultDesc = `Baixada via Catálogo Público do BasyChess (${req.label})`;

  if (req.sourceType === "twic") {
    const issues = (req.twicIssues || [])
      .map((n) => Math.floor(Number(n)))
      .filter((n) => Number.isFinite(n) && n >= 920 && n <= 3000);
    if (issues.length === 0) throw new Error("Nenhuma edição TWIC válida informada.");
    // Sort chronologically (oldest first)
    const uniqueIssues = Array.from(new Set(issues)).sort((a, b) => a - b);
    for (const num of uniqueIssues) {
      tasks.push({
        url: `https://theweekinchess.com/zips/twic${num}g.zip`,
        isZip: true,
        stepLabel: `TWIC #${num}`,
      });
    }
    if (!req.newDatabaseName?.trim()) {
      defaultDbName =
        uniqueIssues.length === 1
          ? `TWIC #${uniqueIssues[0]}`
          : `TWIC #${uniqueIssues[0]}–${uniqueIssues[uniqueIssues.length - 1]}`;
    }
    defaultDesc = `The Week in Chess (${defaultDbName}) — torneios presenciais (OTB)`;
  } else if (req.sourceType === "legend") {
    const leg = VERIFIED_LEGENDS.find((l) => l.id === req.legendId);
    if (!leg) throw new Error("Lenda/Campeão não encontrado no catálogo.");
    tasks.push({ url: leg.url, isZip: true, stepLabel: leg.name });
    if (!req.newDatabaseName?.trim()) defaultDbName = leg.name;
    defaultDesc = `${leg.name} (${leg.title}, ${leg.era}) — PGN Mentor`;
  } else if (req.sourceType === "lichess-elite") {
    const month = String(req.lichessEliteMonth || "").trim();
    if (!/^\d{4}-\d{2}$/.test(month)) throw new Error("Mês Lichess Elite inválido (esperado AAAA-MM).");
    tasks.push({
      url: `https://database.nikonoel.fr/lichess_elite_${month}.zip`,
      isZip: true,
      stepLabel: `Lichess Elite ${month}`,
    });
    if (!req.newDatabaseName?.trim()) defaultDbName = `Lichess Elite ${month}`;
    defaultDesc = `Lichess Elite Database (${month}) — jogadores 2500+ vs 2300+ (sem bullet)`;
  } else if (req.sourceType === "broadcast") {
    const bid = String(req.broadcastId || "").trim();
    if (!/^[a-zA-Z0-9_-]{4,24}$/.test(bid)) throw new Error("ID do torneio Broadcast inválido.");
    tasks.push({
      url: `https://lichess.org/api/broadcast/${bid}.pgn`,
      isZip: false,
      stepLabel: req.label || `Torneio ${bid}`,
    });
    if (!req.newDatabaseName?.trim()) defaultDbName = (req.label || `Torneio ${bid}`).slice(0, 64);
    defaultDesc = `Torneio OTB via Lichess Broadcasts (${req.label || bid})`;
  } else {
    throw new Error("Tipo de fonte pública inválido.");
  }

  const status: PublicDownloadJobStatus = {
    jobId,
    sourceType: req.sourceType,
    label: req.label || defaultDbName,
    status: "downloading",
    stageText: `Preparando download (${tasks[0].stepLabel})...`,
    currentStep: 1,
    totalSteps: tasks.length,
    downloadedBytes: 0,
    totalBytes: 0,
    importedGames: 0,
    skippedDuplicates: 0,
  };

  activeJobs.set(jobId, { status, controller });

  // Run asynchronously so HTTP request returns jobId immediately
  void (async () => {
    const tmpDir = path.join(dataDir, "tmp_public_dl", jobId);
    fs.mkdirSync(tmpDir, { recursive: true });
    let createdNewDbId: string | null = null;

    try {
      let targetDbId = req.targetDatabaseId || "";
      let targetDbName = defaultDbName;

      if (req.targetMode === "existing" && targetDbId && targetDbId !== "__all__") {
        const dbs = await cppCore.listDatabases();
        const found = dbs.find((d) => d.id === targetDbId);
        if (!found) throw new Error("Base de destino selecionada não encontrada.");
        targetDbName = found.name;
      } else {
        const created = await cppCore.createDatabase(defaultDbName, defaultDesc, "public-catalog");
        targetDbId = created.id;
        targetDbName = created.name;
        createdNewDbId = created.id;
      }

      status.databaseId = targetDbId;
      status.databaseName = targetDbName;

      const skipDuplicates = req.skipDuplicates !== false;
      let totalImported = 0;
      let totalSkipped = 0;

      for (let i = 0; i < tasks.length; i++) {
        if (controller.signal.aborted) throw new Error("CANCELLED");
        const task = tasks[i];
        status.currentStep = i + 1;
        status.status = "downloading";
        status.downloadedBytes = 0;
        status.totalBytes = 0;
        status.stageText =
          tasks.length > 1
            ? `Baixando ${task.stepLabel} (${i + 1}/${tasks.length})...`
            : `Baixando ${task.stepLabel}...`;

        const dlPath = path.join(tmpDir, `step_${i}.${task.isZip ? "zip" : "pgn"}`);
        await downloadFileWithProgress(task.url, dlPath, controller.signal, (dl, tot) => {
          status.downloadedBytes = dl;
          status.totalBytes = tot;
        });

        if (controller.signal.aborted) throw new Error("CANCELLED");

        let pgnFiles: string[] = [];
        if (task.isZip) {
          status.status = "extracting";
          status.stageText = `Extraindo ZIP de ${task.stepLabel}...`;
          const stepExtractDir = path.join(tmpDir, `ext_${i}`);
          fs.mkdirSync(stepExtractDir, { recursive: true });
          pgnFiles = extractZipToPgnFiles(dlPath, stepExtractDir);
          try {
            fs.unlinkSync(dlPath);
          } catch {}
          if (pgnFiles.length === 0) {
            throw new Error(`Nenhum arquivo .pgn encontrado dentro de ${task.stepLabel}.`);
          }
        } else {
          pgnFiles = [dlPath];
        }

        status.status = "importing";
        for (const pgnPath of pgnFiles) {
          if (controller.signal.aborted) throw new Error("CANCELLED");
          status.stageText =
            tasks.length > 1
              ? `Importando ${task.stepLabel} (${i + 1}/${tasks.length}) no motor C++20...`
              : `Importando ${task.stepLabel} no motor C++20...`;

          const baseImp = totalImported;
          const res = await cppCore.importPgnFile(
            targetDbId,
            pgnPath,
            { indexPlies: 22, skipDuplicates },
            (p) => {
              status.importedGames = baseImp + (p.imported || 0);
            }
          );
          totalImported += res.imported || 0;
          totalSkipped += res.skipped || 0;
          status.importedGames = totalImported;
          status.skippedDuplicates = totalSkipped;

          try {
            fs.unlinkSync(pgnPath);
          } catch {}

          if (res.canceled) throw new Error("CANCELLED");
        }
      }

      status.status = "done";
      status.stageText = `Concluído! ${totalImported.toLocaleString("pt-BR")} partida(s) importada(s) em "${targetDbName}"${
        totalSkipped > 0 ? ` (${totalSkipped.toLocaleString("pt-BR")} duplicadas ignoradas)` : ""
      }.`;
    } catch (err: any) {
      const isCancelled = controller.signal.aborted || err?.message === "CANCELLED" || err?.name === "AbortError";
      if (isCancelled) {
        status.status = "cancelled";
        status.stageText = "Operação cancelada.";
      } else {
        status.status = "error";
        status.error = err?.message || "Falha ao baixar ou importar a base pública.";
        status.stageText = status.error || "Erro no download.";
        // If we created an empty brand-new database and imported 0 games before failing, clean it up
        if (createdNewDbId && status.importedGames === 0) {
          try {
            await cppCore.deleteDatabase(createdNewDbId);
          } catch {}
        }
      }
    } finally {
      // ALWAYS remove temp download & extracted PGNs immediately (zero leftover disk space!)
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      } catch {}
      // Keep job status in memory for 10 minutes then expire
      setTimeout(() => {
        activeJobs.delete(jobId);
      }, 10 * 60 * 1000).unref();
    }
  })();

  return status;
}
