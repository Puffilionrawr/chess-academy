import { Chess } from 'chess.js';
import type { ChessComTimeClass, GameOutcome, ScoutedGame } from '../types/scouting';
import {
  type RawChessComGame,
  buildScoutedGameFromRaw,
  countFullMovesFromPgn,
  findCachedScoutedGameById,
  loadRecentScoutedUsernames,
  normalizeChessComOpeningName,
  parseChessComInput,
  saveRecentScoutedUsername,
} from './chessComScouting';

const CHESS_COM_API_BASE = 'https://api.chess.com/pub';
const LINK_REVIEW_HISTORY_KEY = 'karsa_catur_link_reviews_v1';
const MAX_LINK_REVIEWS = 12;

export interface ParsedChessComGameUrl {
  gameId: string;
  gameType: 'live' | 'daily' | 'any';
  canonicalUrl: string;
  usernameHint: string | null;
}

export type ParseGameUrlResult =
  | { ok: true; data: ParsedChessComGameUrl }
  | { ok: false; error: string };

export interface SavedLinkReviewItem {
  id: string;
  savedAtIso: string;
  displayUsername: string;
  game: ScoutedGame;
  source: 'link' | 'pgn';
}

export type ResolveGameLinkResult =
  | {
      ok: true;
      game: ScoutedGame;
      displayUsername: string;
      resolvedFrom: 'cache' | 'archive';
      matchedUsername: string;
    }
  | {
      ok: false;
      needsUsername: boolean;
      parsed?: ParsedChessComGameUrl;
      error: string;
    };

/**
 * Parses any standard Chess.com game URL format into a gameId, type (live/daily/any),
 * canonical URL, and optional `?username=` hint if present in the query string.
 */
export function parseChessComGameUrl(rawInput: string): ParseGameUrlResult {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {
      ok: false,
      error: 'Masukkan tautan game Chess.com terlebih dahulu (contoh: https://www.chess.com/game/live/123456789).',
    };
  }

  const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    return {
      ok: false,
      error: 'Format tautan tidak valid. Tempel tautan lengkap seperti https://www.chess.com/game/live/123456789.',
    };
  }

  const host = parsed.hostname.toLowerCase();
  if (host !== 'chess.com' && !host.endsWith('.chess.com')) {
    return {
      ok: false,
      error: 'Tautan harus berasal dari domain chess.com. Untuk partai dari situs lain (seperti Lichess), gunakan tab "Tempel PGN".',
    };
  }

  const segments = parsed.pathname
    .split('/')
    .map((s) => decodeURIComponent(s).trim().toLowerCase())
    .filter(Boolean);

  let gameId: string | null = null;
  let gameType: 'live' | 'daily' | 'any' = 'any';

  // Supported patterns:
  // /game/live/123456789
  // /game/daily/123456789
  // /live/game/123456789
  // /daily/game/123456789
  // /analysis/game/live/123456789
  // /analysis/game/daily/123456789
  // /game/123456789
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    if (seg === 'live' && segments[i + 1] && /^\d+$/.test(segments[i + 1])) {
      gameType = 'live';
      gameId = segments[i + 1];
      break;
    }
    if (seg === 'daily' && segments[i + 1] && /^\d+$/.test(segments[i + 1])) {
      gameType = 'daily';
      gameId = segments[i + 1];
      break;
    }
    if (
      (seg === 'live' || seg === 'daily') &&
      segments[i + 1] === 'game' &&
      segments[i + 2] &&
      /^\d+$/.test(segments[i + 2])
    ) {
      gameType = seg;
      gameId = segments[i + 2];
      break;
    }
    if (seg === 'game' && segments[i + 1] && /^\d+$/.test(segments[i + 1])) {
      gameType = 'any';
      gameId = segments[i + 1];
      break;
    }
  }

  if (!gameId) {
    return {
      ok: false,
      error:
        'ID pertandingan tidak ditemukan di tautan tersebut. Pastikan tautan mengarah ke partai spesifik (mis. https://www.chess.com/game/live/191483493482), bukan halaman profil.',
    };
  }

  const rawUserParam =
    parsed.searchParams.get('username') ||
    parsed.searchParams.get('player') ||
    parsed.searchParams.get('user');
  const parsedUser = rawUserParam ? parseChessComInput(rawUserParam) : null;
  const usernameHint = parsedUser && parsedUser.ok ? parsedUser.username : null;

  const canonicalType = gameType === 'daily' ? 'daily' : 'live';
  const canonicalUrl = `https://www.chess.com/game/${canonicalType}/${gameId}`;

  return {
    ok: true,
    data: {
      gameId,
      gameType,
      canonicalUrl,
      usernameHint,
    },
  };
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 13000): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (res.status === 404) throw new Error('CHESS_COM_404');
    if (res.status === 429) throw new Error('CHESS_COM_429');
    if (!res.ok) throw new Error(`HTTP_${res.status}`);
    return (await res.json()) as T;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Permintaan ke API Chess.com melewati batas waktu (timeout).');
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
  }
}

function matchesRawGameId(
  rawUrl: string | undefined,
  gameId: string,
  gameType: 'live' | 'daily' | 'any'
): boolean {
  if (!rawUrl) return false;
  const clean = rawUrl.trim().replace(/\/+$/, '').toLowerCase();
  if (!clean.endsWith(`/${gameId}`)) return false;
  if (gameType === 'live') return clean.includes('/live/');
  if (gameType === 'daily') return clean.includes('/daily/');
  return true;
}

/**
 * Resolves a Chess.com game URL to a reviewable ScoutedGame (with full PGN) using:
 *   1. Instant local scouting cache / recent link history lookup
 *   2. Explicit username (or `?username=` query param) archive scan via official CORS-enabled PubAPI
 *   3. Automatic probe of recently scouted usernames (up to 2 latest monthly archives each)
 */
export async function resolveChessComGameFromLink(params: {
  rawUrl: string;
  usernameOverride?: string;
  /** Optional YYYY-MM filter (e.g. "2026-12") to jump straight to an older archive month */
  yearMonth?: string;
  onProgress?: (stage: string) => void;
}): Promise<ResolveGameLinkResult> {
  const parsedRes = parseChessComGameUrl(params.rawUrl);
  if (!parsedRes.ok) {
    return { ok: false, needsUsername: false, error: parsedRes.error };
  }
  const parsed = parsedRes.data;

  // 1. Check recent link review history first (instant if PGN is stored)
  const savedHistory = loadRecentLinkReviews();
  const historyHit = savedHistory.find(
    (item) => matchesRawGameId(item.game.url, parsed.gameId, parsed.gameType) && Boolean(item.game.pgn)
  );
  if (historyHit) {
    return {
      ok: true,
      game: historyHit.game,
      displayUsername: historyHit.displayUsername,
      resolvedFrom: 'cache',
      matchedUsername: historyHit.displayUsername,
    };
  }

  // 2. Check scouting cache (instant if already scouted)
  const cachedHit = findCachedScoutedGameById(parsed.gameId, parsed.gameType);
  if (cachedHit) {
    return {
      ok: true,
      game: cachedHit.game,
      displayUsername: cachedHit.displayUsername,
      resolvedFrom: 'cache',
      matchedUsername: cachedHit.displayUsername,
    };
  }

  // 3. Build prioritized candidate username list
  const explicitRaw = (params.usernameOverride ?? '').trim();
  let explicitUsername: string | null = null;
  if (explicitRaw) {
    const uParsed = parseChessComInput(explicitRaw);
    if (!uParsed.ok) {
      return {
        ok: false,
        needsUsername: true,
        parsed,
        error: uParsed.error,
      };
    }
    explicitUsername = uParsed.username;
  }

  const candidates: Array<{ username: string; maxArchives: number; isExplicit: boolean }> = [];
  const seen = new Set<string>();
  const addCandidate = (u: string | null, maxArchives: number, isExplicit: boolean) => {
    if (!u) return;
    const lower = u.toLowerCase();
    if (seen.has(lower)) return;
    seen.add(lower);
    candidates.push({ username: lower, maxArchives, isExplicit });
  };

  addCandidate(explicitUsername, 6, true);
  addCandidate(parsed.usernameHint, 6, true);

  // Only auto-probe recent scouted users if user didn't specify a specific username
  if (!explicitUsername) {
    for (const recent of loadRecentScoutedUsernames().slice(0, 3)) {
      addCandidate(recent, 2, false);
    }
  }

  if (candidates.length === 0) {
    return {
      ok: false,
      needsUsername: true,
      parsed,
      error:
        'PubAPI resmi Chess.com tidak menyediakan lookup langsung berdasarkan ID game saja (endpoint web www.chess.com diblokir CORS). Masukkan username salah satu pemain (Putih atau Hitam) di bawah, atau tempel PGN partai di tab "Tempel PGN".',
    };
  }

  const cleanYearMonth = (params.yearMonth ?? '').trim();
  const ymMatch = cleanYearMonth.match(/^(\d{4})-(\d{2})$/);

  for (const cand of candidates) {
    try {
      let archiveUrls: string[];
      if (ymMatch) {
        archiveUrls = [
          `${CHESS_COM_API_BASE}/player/${encodeURIComponent(cand.username)}/games/${ymMatch[1]}/${ymMatch[2]}`,
        ];
      } else {
        params.onProgress?.(`Mengambil daftar arsip akun "${cand.username}"...`);
        const archPayload = await fetchJsonWithTimeout<{ archives?: string[] }>(
          `${CHESS_COM_API_BASE}/player/${encodeURIComponent(cand.username)}/games/archives`
        );
        const all = archPayload.archives ?? [];
        // Search newest monthly archives first
        archiveUrls = all.slice(-cand.maxArchives).reverse();
      }

      for (let i = 0; i < archiveUrls.length; i++) {
        const archiveUrl = archiveUrls[i];
        const ymLabel = archiveUrl.match(/\/(\d{4})\/(\d{2})$/)
          ? archiveUrl.slice(-7)
          : `${i + 1}/${archiveUrls.length}`;
        params.onProgress?.(
          `Mencari partai #${parsed.gameId} di arsip ${cand.username} (${ymLabel})...`
        );

        const monthPayload = await fetchJsonWithTimeout<{ games?: RawChessComGame[] }>(
          archiveUrl,
          15000
        );
        const foundRaw = (monthPayload.games ?? []).find((g) =>
          matchesRawGameId(g.url, parsed.gameId, parsed.gameType)
        );
        if (foundRaw) {
          if (foundRaw.rules && foundRaw.rules !== 'chess') {
            return {
              ok: false,
              needsUsername: false,
              parsed,
              error: `Partai #${parsed.gameId} adalah varian "${foundRaw.rules}", sedangkan review Stockfish hanya mendukung catur standar.`,
            };
          }
          if (!foundRaw.pgn) {
            return {
              ok: false,
              needsUsername: false,
              parsed,
              error: `Partai #${parsed.gameId} ditemukan tetapi belum memiliki notasi PGN di arsip Chess.com.`,
            };
          }
          const built = buildScoutedGameFromRaw(foundRaw, cand.username, archiveUrl);
          if (!built) {
            return {
              ok: false,
              needsUsername: false,
              parsed,
              error: 'Gagal membaca metadata partai dari arsip Chess.com.',
            };
          }
          saveRecentScoutedUsername(built.displayUsername);
          return {
            ok: true,
            game: built.game,
            displayUsername: built.displayUsername,
            resolvedFrom: 'archive',
            matchedUsername: built.displayUsername,
          };
        }
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'CHESS_COM_404' && cand.isExplicit) {
        return {
          ok: false,
          needsUsername: true,
          parsed,
          error: `Akun Chess.com "${cand.username}" tidak ditemukan. Periksa ejaan username pemain.`,
        };
      }
      if (err instanceof Error && err.message === 'CHESS_COM_429') {
        return {
          ok: false,
          needsUsername: false,
          parsed,
          error:
            'API Chess.com sedang membatasi permintaan sementara (HTTP 429). Tunggu beberapa detik lalu coba lagi.',
        };
      }
      if (cand.isExplicit) {
        return {
          ok: false,
          needsUsername: false,
          parsed,
          error:
            err instanceof Error
              ? err.message
              : 'Gagal menghubungi API Chess.com. Periksa koneksi internetmu.',
        };
      }
    }
  }

  if (explicitUsername || parsed.usernameHint) {
    const who = explicitUsername ?? parsed.usernameHint;
    return {
      ok: false,
      needsUsername: false,
      parsed,
      error: ymMatch
        ? `Partai #${parsed.gameId} tidak ditemukan di arsip ${who} pada bulan ${ymMatch[1]}-${ymMatch[2]}. Coba ubah Bulan & Tahun atau periksa username pemain.`
        : `Partai #${parsed.gameId} tidak ditemukan pada 6 bulan terakhir arsip "${who}". Jika partai lebih lama, pilih Bulan & Tahun pertandingan di bawah atau gunakan tab "Tempel PGN".`,
    };
  }

  return {
    ok: false,
    needsUsername: true,
    parsed,
    error: `Partai #${parsed.gameId} tidak ditemukan pada arsip terbaru akun yang terakhir di-scout. Masukkan username salah satu pemain (Putih atau Hitam) di bawah, atau tempel PGN partai.`,
  };
}

function inferTimeClassFromPgnControl(tc: string | undefined): ChessComTimeClass {
  if (!tc || tc === '-') return 'rapid';
  if (tc.includes('/')) return 'daily';
  const baseSec = parseInt(tc.split('+')[0], 10);
  if (Number.isNaN(baseSec)) return 'rapid';
  if (baseSec < 180) return 'bullet';
  if (baseSec < 600) return 'blitz';
  return 'rapid';
}

/**
 * Parses arbitrary pasted PGN (from Chess.com Share->PGN, Lichess, or OTB)
 * into a reviewable ScoutedGame ready for GameReviewView.
 */
export function buildScoutedGameFromPgn(
  rawPgn: string
): { ok: true; game: ScoutedGame; displayUsername: string } | { ok: false; error: string } {
  const trimmed = rawPgn.trim();
  if (!trimmed) {
    return { ok: false, error: 'Tempel notasi PGN terlebih dahulu.' };
  }

  const chess = new Chess();
  try {
    chess.loadPgn(trimmed);
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? `Format PGN tidak valid: ${err.message}`
          : 'Format PGN tidak dapat dibaca. Pastikan menyalin seluruh teks PGN dengan benar.',
    };
  }

  const history = chess.history();
  if (history.length === 0) {
    return { ok: false, error: 'PGN tidak berisi langkah catur untuk direview.' };
  }

  const headers = chess.getHeaders();
  const whiteName = headers.White?.trim() || 'Putih';
  const blackName = headers.Black?.trim() || 'Hitam';
  const whiteElo = parseInt(headers.WhiteElo ?? '0', 10) || 0;
  const blackElo = parseInt(headers.BlackElo ?? '0', 10) || 0;
  const resultHeader = headers.Result?.trim() || '*';

  let outcome: GameOutcome = 'draw';
  if (resultHeader === '1-0') outcome = 'win';
  else if (resultHeader === '0-1') outcome = 'loss';

  const terminationText = headers.Termination?.trim();
  const terminationLabel =
    terminationText ||
    (chess.isCheckmate()
      ? 'Skakmat'
      : outcome === 'draw'
      ? 'Remis'
      : 'Selesai');

  const opening = normalizeChessComOpeningName(headers.ECOUrl || headers.ECO, trimmed);
  const moveCount = countFullMovesFromPgn(trimmed) || Math.ceil(history.length / 2);

  let endTimeUnix = Math.floor(Date.now() / 1000);
  const dateStr = headers.UTCDate || headers.Date;
  if (dateStr && /^\d{4}\.\d{2}\.\d{2}$/.test(dateStr)) {
    const iso = dateStr.replace(/\./g, '-') + 'T' + (headers.UTCTime || '12:00:00') + 'Z';
    const ms = Date.parse(iso);
    if (!Number.isNaN(ms)) endTimeUnix = Math.floor(ms / 1000);
  }

  const sourceLink = headers.Link?.trim() || headers.Site?.trim();
  const validLink =
    sourceLink && /^https?:\/\//i.test(sourceLink)
      ? sourceLink
      : `pgn://local/${Date.now()}`;

  const game: ScoutedGame = {
    id: validLink.startsWith('http') ? validLink : `pgn-${Date.now()}`,
    url: validLink.startsWith('http') ? validLink : 'https://www.chess.com/',
    endTimeUnix,
    timeClass: inferTimeClassFromPgnControl(headers.TimeControl),
    timeControl: headers.TimeControl || '-',
    rated: true,
    playerColor: 'w',
    playerRating: whiteElo,
    opponentUsername: blackName,
    opponentRating: blackElo,
    outcome,
    playerResultCode: resultHeader === '1-0' ? 'win' : resultHeader === '0-1' ? 'resigned' : 'agreed',
    opponentResultCode: resultHeader === '0-1' ? 'win' : resultHeader === '1-0' ? 'resigned' : 'agreed',
    terminationCategory: chess.isCheckmate() ? 'checkmate' : outcome === 'draw' ? 'draw' : 'other',
    terminationLabel,
    eco: opening.eco,
    openingName: opening.name,
    moveCount,
    playerAccuracy: null,
    accuracySource: null,
    pgn: trimmed,
  };

  return { ok: true, game, displayUsername: whiteName };
}

export function loadRecentLinkReviews(): SavedLinkReviewItem[] {
  try {
    const raw = localStorage.getItem(LINK_REVIEW_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SavedLinkReviewItem[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveRecentLinkReview(item: SavedLinkReviewItem): SavedLinkReviewItem[] {
  const existing = loadRecentLinkReviews().filter(
    (x) => x.id !== item.id && x.game.url !== item.game.url
  );
  const next = [item, ...existing].slice(0, MAX_LINK_REVIEWS);
  try {
    localStorage.setItem(LINK_REVIEW_HISTORY_KEY, JSON.stringify(next));
  } catch {
    // Fallback without PGN if quota is tight
    const compact = next.map((x) => {
      const { pgn: _omit, ...restGame } = x.game;
      void _omit;
      return { ...x, game: restGame };
    });
    try {
      localStorage.setItem(LINK_REVIEW_HISTORY_KEY, JSON.stringify(compact));
    } catch {
      // Ignore
    }
  }
  return next;
}

export function deleteRecentLinkReview(id: string): SavedLinkReviewItem[] {
  const next = loadRecentLinkReviews().filter((x) => x.id !== id);
  try {
    localStorage.setItem(LINK_REVIEW_HISTORY_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }
  return next;
}
