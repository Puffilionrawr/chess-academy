import { Chess } from 'chess.js';
import { OPENING_BOOK } from '../data/openings';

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

const explorerCache = new Map<string, ExplorerResponse>();

/**
 * Offline fallback built from our local 59-opening book so the Explorer still
 * displays standard continuations even without internet connectivity.
 */
function buildOfflineFallback(fen: string, sanHistory: string[]): ExplorerResponse {
  const nextMoveCounts = new Map<string, number>();

  for (const entry of OPENING_BOOK) {
    const tokens = entry.moves.split(' ');
    if (tokens.length <= sanHistory.length) continue;

    let matches = true;
    for (let i = 0; i < sanHistory.length; i++) {
      if (tokens[i] !== sanHistory[i]) {
        matches = false;
        break;
      }
    }
    if (!matches) continue;

    const nextSan = tokens[sanHistory.length];
    nextMoveCounts.set(nextSan, (nextMoveCounts.get(nextSan) ?? 0) + 1);
  }

  const moves: ExplorerMoveStat[] = [];
  const chess = new Chess(fen);
  for (const [san, weight] of nextMoveCounts.entries()) {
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

  // Ensure legal board check used
  void chess;
  moves.sort((a, b) => b.total - a.total);

  return {
    source: 'offline-book',
    white: 40,
    draws: 30,
    black: 30,
    opening: null,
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
  database: ExplorerDatabase
): Promise<{ data: ExplorerResponse; warning?: string }> {
  const cacheKey = `${database}::${fen}`;
  const cached = explorerCache.get(cacheKey);
  if (cached) {
    return { data: cached };
  }

  const encodedFen = encodeURIComponent(fen);
  const url =
    database === 'masters'
      ? `https://explorer.lichess.ovh/masters?fen=${encodedFen}&moves=12`
      : `https://explorer.lichess.ovh/lichess?fen=${encodedFen}&ratings=1600,1800,2000,2200,2500&speeds=rapid,classical&moves=12`;

  try {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 7000);
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    window.clearTimeout(timeoutId);

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }

    const raw = (await res.json()) as RawLichessExplorerPayload;
    const moves: ExplorerMoveStat[] = (raw.moves ?? []).map((m) => ({
      uci: m.uci,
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

    explorerCache.set(cacheKey, parsed);
    return { data: parsed };
  } catch {
    const fallback = buildOfflineFallback(fen, sanHistory);
    return {
      data: fallback,
      warning:
        'Database live Lichess sedang tidak dapat dijangkau (offline atau rate limit). Menampilkan buku pembukaan lokal.',
    };
  }
}
