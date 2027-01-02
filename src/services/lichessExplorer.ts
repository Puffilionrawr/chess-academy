import { Chess } from 'chess.js';
import { detectOpening, getOfflineBookContinuations } from '../data/openings';

export type ExplorerDatabase = 'masters' | 'lichess';

export interface ExplorerMoveStat {
  uci: string;
  san: string;
  white: number;
  draws: number;
  black: number;
  total: number;
  averageRating: number | null;
}

export interface ExplorerResponse {
  source: ExplorerDatabase | 'offline-book';
  white: number;
  draws: number;
  black: number;
  opening: { eco: string; name: string } | null;
  moves: ExplorerMoveStat[];
}

interface RawLichessExplorerPayload {
  white?: number;
  draws?: number;
  black?: number;
  opening?: { eco: string; name: string } | null;
  moves?: Array<{
    uci: string;
    san: string;
    white: number;
    draws: number;
    black: number;
    averageRating?: number;
  }>;
}

const MAX_EXPLORER_CACHE = 200;
const explorerCache = new Map<string, ExplorerResponse>();

function setExplorerCache(key: string, value: ExplorerResponse): void {
  if (explorerCache.has(key)) {
    explorerCache.delete(key);
  }
  explorerCache.set(key, value);
  while (explorerCache.size > MAX_EXPLORER_CACHE) {
    const oldest = explorerCache.keys().next().value;
    if (oldest === undefined) break;
    explorerCache.delete(oldest);
  }
}

function normalizeFenCacheKey(fen: string): string {
  return fen.trim().split(/\s+/).slice(0, 4).join(' ');
}

/**
 * Normalizes Lichess Shredder/Chess960 castling UCI (e.g. e1h1 -> e1g1, e1a1 -> e1c1)
 * against the actual position so chess.js moves and board preview arrows are always valid.
 */
export function normalizeExplorerMoveUci(fen: string, rawUci: string, san: string): string {
  try {
    const temp = new Chess(fen);
    const res = temp.move(san);
    if (res) {
      return `${res.from}${res.to}${res.promotion ?? ''}`;
    }
  } catch {
    // Fallback to explicit standard castling map below
  }
  if (san === 'O-O' || san === 'O-O+' || san === 'O-O#') {
    if (rawUci === 'e1h1') return 'e1g1';
    if (rawUci === 'e8h8') return 'e8g8';
  }
  if (san === 'O-O-O' || san === 'O-O-O+' || san === 'O-O-O#') {
    if (rawUci === 'e1a1') return 'e1c1';
    if (rawUci === 'e8a8') return 'e8c8';
  }
  return rawUci;
}

/**
 * Offline fallback built from our 3,911-line ECO opening trie so the Explorer still
 * displays standard continuations even without internet connectivity.
 */
function buildOfflineFallback(fen: string, sanHistory: string[]): ExplorerResponse {
  const continuations = getOfflineBookContinuations(sanHistory).slice(0, 12);
  const detected = detectOpening(sanHistory, fen);

  const moves: ExplorerMoveStat[] = [];
  for (const { san, weight } of continuations) {
    try {
      const temp = new Chess(fen);
      const res = temp.move(san);
      if (!res) continue;
      moves.push({
        uci: `${res.from}${res.to}${res.promotion ?? ''}`,
        san: res.san,
        white: weight * 40,
        draws: weight * 30,
        black: weight * 30,
        total: weight * 100,
        averageRating: null,
      });
    } catch {
      // Ignore mismatch
    }
  }

  return {
    source: 'offline-book',
    white: 40,
    draws: 30,
    black: 30,
    opening: detected ? { eco: detected.entry.eco, name: detected.entry.indonesianName } : null,
    moves,
  };
}

/**
 * Fetches live opening statistics and continuations from the public Lichess Opening Explorer API.
 * Falls back gracefully to the local opening book when offline or rate-limited.
 */
export async function fetchOpeningExplorer(
  fen: string,
  sanHistory: string[],
  database: ExplorerDatabase,
  options?: { signal?: AbortSignal }
): Promise<{ data: ExplorerResponse; warning?: string }> {
  const callerSignal = options?.signal;
  if (callerSignal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  const cacheKey = `${database}::${normalizeFenCacheKey(fen)}`;
  const cached = explorerCache.get(cacheKey);
  if (cached) {
    return { data: cached };
  }

  const encodedFen = encodeURIComponent(fen);
  const url =
    database === 'masters'
      ? `https://explorer.lichess.ovh/masters?fen=${encodedFen}&moves=12`
      : `https://explorer.lichess.ovh/lichess?fen=${encodedFen}&ratings=1600,1800,2000,2200,2500&speeds=rapid,classical&moves=12`;

  const controller = new AbortController();
  const onCallerAbort = () => controller.abort();
  callerSignal?.addEventListener('abort', onCallerAbort, { once: true });
  const timeoutId = window.setTimeout(() => controller.abort(), 7000);

  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }

    const raw = (await res.json()) as RawLichessExplorerPayload;
    const moves: ExplorerMoveStat[] = (raw.moves ?? []).map((m) => ({
      uci: normalizeExplorerMoveUci(fen, m.uci, m.san),
      san: m.san,
      white: m.white,
      draws: m.draws,
      black: m.black,
      total: m.white + m.draws + m.black,
      averageRating: m.averageRating ?? null,
    }));

    const parsed: ExplorerResponse = {
      source: database,
      white: raw.white ?? 0,
      draws: raw.draws ?? 0,
      black: raw.black ?? 0,
      opening: raw.opening ?? null,
      moves,
    };

    setExplorerCache(cacheKey, parsed);
    return { data: parsed };
  } catch (err) {
    if (callerSignal?.aborted) {
      throw err;
    }
    const fallback = buildOfflineFallback(fen, sanHistory);
    return {
      data: fallback,
      warning:
        'Database live Lichess sedang tidak dapat dijangkau (offline atau rate limit). Menampilkan buku pembukaan lokal.',
    };
  } finally {
    window.clearTimeout(timeoutId);
    callerSignal?.removeEventListener('abort', onCallerAbort);
  }
}
