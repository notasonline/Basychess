// Complete JeffML/eco.json opening position recognizer (~15,540 positions)
// Loads lazily from /data/eco-positions.json and caches in memory for O(1) live board lookups.

export interface DetectedOpening {
  eco: string;
  name: string;
  moves: string;
}

type RawEcoMap = Record<string, [string, string, string]>;

let cachedMap: RawEcoMap | null = null;
let loadPromise: Promise<RawEcoMap> | null = null;

function fenToEpd(fen: string): string {
  const parts = fen.trim().split(/\s+/);
  return parts.slice(0, 4).join(" ");
}

export function preloadOpeningBook(): Promise<RawEcoMap> {
  if (cachedMap) return Promise.resolve(cachedMap);
  if (!loadPromise) {
    loadPromise = fetch("/data/eco-positions.json")
      .then((res) => (res.ok ? res.json() : {}))
      .then((data: RawEcoMap) => {
        cachedMap = data || {};
        return cachedMap;
      })
      .catch(() => {
        cachedMap = {};
        return cachedMap;
      });
  }
  return loadPromise;
}

export function lookupOpeningByFen(fen: string): DetectedOpening | null {
  if (!cachedMap || !fen) return null;
  const hit = cachedMap[fenToEpd(fen)];
  if (!hit) return null;
  return { eco: hit[0], name: hit[1], moves: hit[2] };
}

/**
 * Walk a sequence of FENs from root to the current node and return the deepest
 * matching named opening from the full 15,540-position JeffML/eco.json database.
 */
export function detectDeepestOpening(fensFromRootToCurrent: string[]): DetectedOpening | null {
  if (!cachedMap || fensFromRootToCurrent.length === 0) return null;
  for (let i = fensFromRootToCurrent.length - 1; i >= 0; i--) {
    const hit = cachedMap[fenToEpd(fensFromRootToCurrent[i])];
    if (hit) {
      return { eco: hit[0], name: hit[1], moves: hit[2] };
    }
  }
  return null;
}
