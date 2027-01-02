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
  /** Primary username hint (from `?username=` query param or Share `UserA vs UserB` text) */
  usernameHint: string | null;
  /** All extracted candidate usernames ordered by confidence */
  usernameHints: string[];
  /** True when the URL was extracted from surrounding noisy text/chat/Share message */
  extractedFromText: boolean;
}

export type ParseGameUrlResult =
  | { ok: true; data: ParsedChessComGameUrl }
  | { ok: false; error: string; looksLikePgn?: boolean; isProfileLink?: boolean };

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
      looksLikePgn?: boolean;
      isProfileLink?: boolean;
      parsed?: ParsedChessComGameUrl;
      error: string;
    };

const MAX_LINK_INPUT_LENGTH = 20_000;

const IGNORED_VS_WORDS = new Set([
  'chess',
  'game',
  'live',
  'daily',
  'review',
  'putih',
  'hitam',
  'white',
  'black',
  'player',
  'bot',
  'http',
  'https',
  'www',
  'com',
]);

function looksLikeRawPgn(text: string): boolean {
  if (/\[(Event|Site|White|Black|Result|FEN|ECO)\s+"[^"]*"\]/i.test(text)) {
    return true;
  }
  return /\b1\.\s*(?:[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8]|O-O)(?:\+|#)?\s+(?:[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8]|O-O)/i.test(
    text
  );
}

function stripTrailingPunctuation(token: string): string {
  return token.replace(/[.,;:!?)\]}"'>]+$/g, '').replace(/^[(\[{"'<]+/g, '');
}

/**
 * Extracts all URL-like tokens (including schemeless `chess.com/...`) from arbitrary noisy text.
 */
function extractCandidateUrlTokens(text: string): string[] {
  const results: string[] = [];
  const seen = new Set<string>();

  const add = (raw: string) => {
    const cleaned = stripTrailingPunctuation(raw.trim());
    if (!cleaned || seen.has(cleaned)) return;
    seen.add(cleaned);
    results.push(cleaned);
  };

  // 1. Explicit http(s):// URLs anywhere in text
  const httpMatches = text.match(/https?:\/\/[^\s<>"'`]+/gi) ?? [];
  for (const m of httpMatches) add(m);

  // 2. Schemeless chess.com/... links anywhere in text
  const chessComRegex = /(?:^|[\s(\[{"'<-])((?:[a-z0-9-]+\.)?chess\.com\/[^\s<>"'`]+)/gi;
  let match: RegExpExecArray | null;
  while ((match = chessComRegex.exec(text)) !== null) {
    if (match[1]) add(`https://${match[1]}`);
  }

  return results;
}

/**
 * Extracts candidate player usernames from Chess.com mobile Share messages or chat text
 * (e.g. "Check out this #chess game: TheGreatTomo vs BestKnightAsia - https://...").
 */
function extractVsUsernameHints(text: string): string[] {
  const withoutUrls = text.replace(/https?:\/\/\S+/gi, ' ').replace(/(?:www\.)?chess\.com\/\S+/gi, ' ');
  const hints: string[] = [];
  const seen = new Set<string>();
  const vsRegex = /\b([a-zA-Z0-9][a-zA-Z0-9_-]{2,24})\s+vs\.?\s+([a-zA-Z0-9][a-zA-Z0-9_-]{2,24})\b/gi;

  let m: RegExpExecArray | null;
  while ((m = vsRegex.exec(withoutUrls)) !== null) {
    for (const rawName of [m[1], m[2]]) {
      const lower = rawName.toLowerCase();
      if (IGNORED_VS_WORDS.has(lower) || /^\d+$/.test(lower) || seen.has(lower)) continue;
      seen.add(lower);
      hints.push(lower);
    }
  }
  return hints;
}

/**
 * Parses a Chess.com game URL cleanly even when embedded inside noisy chat text,
 * trailing punctuation, or Chess.com mobile Share messages.
 * Also detects accidentally pasted raw PGN or Chess.com profile links.
 */
export function parseChessComGameUrl(rawInput: string): ParseGameUrlResult {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {
      ok: false,
      error:
        'Masukkan tautan game Chess.com terlebih dahulu (contoh: https://www.chess.com/game/live/123456789).',
    };
  }

  if (trimmed.length > MAX_LINK_INPUT_LENGTH) {
    return {
      ok: false,
      error: 'Teks terlalu panjang. Tempel tautan game Chess.com saja (atau gunakan tab "Tempel PGN").',
    };
  }

  const candidateTokens = extractCandidateUrlTokens(trimmed);
  // Fallback: if no explicit http/chess.com substring matched, try whole trimmed input if it has no whitespace
  if (candidateTokens.length === 0 && !/\s/.test(trimmed) && trimmed.includes('.')) {
    candidateTokens.push(
      /^https?:\/\//i.test(trimmed) ? stripTrailingPunctuation(trimmed) : `https://${stripTrailingPunctuation(trimmed)}`
    );
  }

  let sawChessComHost = false;
  let sawProfileUrl = false;
  let sawOtherHost = false;

  for (const token of candidateTokens) {
    let parsed: URL;
    try {
      parsed = new URL(token);
    } catch {
      continue;
    }

    const host = parsed.hostname.toLowerCase();
    if (host !== 'chess.com' && !host.endsWith('.chess.com')) {
      sawOtherHost = true;
      continue;
    }
    sawChessComHost = true;

    const segments = parsed.pathname
      .split('/')
      .map((s) => {
        try {
          return decodeURIComponent(s).trim().toLowerCase();
        } catch {
          return s.trim().toLowerCase();
        }
      })
      .filter(Boolean);

    if (segments[0] === 'member' || segments[0] === 'players') {
      sawProfileUrl = true;
    }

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

    if (gameId) {
      const rawUserParam =
        parsed.searchParams.get('username') ||
        parsed.searchParams.get('player') ||
        parsed.searchParams.get('user');
      const parsedUser = rawUserParam ? parseChessComInput(rawUserParam) : null;

      const usernameHints: string[] = [];
      const seenHints = new Set<string>();
      const pushHint = (u: string | null) => {
        if (!u) return;
        const lower = u.toLowerCase();
        if (!seenHints.has(lower)) {
          seenHints.add(lower);
          usernameHints.push(lower);
        }
      };

      pushHint(parsedUser && parsedUser.ok ? parsedUser.username : null);
      for (const vsUser of extractVsUsernameHints(trimmed)) {
        pushHint(vsUser);
      }

      const canonicalType = gameType === 'daily' ? 'daily' : 'live';
      const canonicalUrl = `https://www.chess.com/game/${canonicalType}/${gameId}`;
      const normalizedRaw = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
      const extractedFromText = normalizedRaw.replace(/\/+$/, '') !== token.replace(/\/+$/, '');

      return {
        ok: true,
        data: {
          gameId,
          gameType,
          canonicalUrl,
          usernameHint: usernameHints[0] ?? null,
          usernameHints,
          extractedFromText,
        },
      };
    }
  }

  // No valid Chess.com game URL found — return the sharpest contextual diagnosis
  if (looksLikeRawPgn(trimmed)) {
    return {
      ok: false,
      looksLikePgn: true,
      error:
        'Teks ini terlihat seperti notasi PGN, bukan tautan game Chess.com. Klik "Review sebagai PGN" di bawah untuk langsung menganalisisnya.',
    };
  }

  if (sawProfileUrl) {
    return {
      ok: false,
      isProfileLink: true,
      error:
        'Ini adalah tautan profil Chess.com (bukan tautan partai spesifik). Untuk melihat seluruh partai akun, buka tab "Scouting"; untuk review 1 partai di sini, tempel tautan seperti https://www.chess.com/game/live/191483493482.',
    };
  }

  if (sawChessComHost) {
    return {
      ok: false,
      error:
        'ID pertandingan tidak ditemukan di tautan Chess.com tersebut. Pastikan tautan mengarah ke partai spesifik (mis. https://www.chess.com/game/live/191483493482).',
    };
  }

  if (sawOtherHost) {
    return {
      ok: false,
      error:
        'Tautan harus berasal dari domain chess.com. Untuk partai dari situs lain (seperti Lichess), gunakan tab "Tempel PGN".',
    };
  }

  return {
    ok: false,
    error:
      'Tidak ditemukan tautan game Chess.com yang valid pada teks tersebut. Tempel link seperti https://www.chess.com/game/live/191483493482 atau pesan Share langsung dari aplikasi Chess.com.',
  };
}

async function fetchJsonWithTimeout<T>(
  url: string,
  timeoutMs = 13000,
  callerSignal?: AbortSignal
): Promise<T> {
  if (callerSignal?.aborted) throw new Error('LINK_ABORTED');
  const controller = new AbortController();
  const onCallerAbort = () => controller.abort();
  callerSignal?.addEventListener('abort', onCallerAbort, { once: true });
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (res.status === 404) throw new Error('CHESS_COM_404');
    if (res.status === 410) throw new Error('CHESS_COM_410');
    if (res.status === 429) throw new Error('CHESS_COM_429');
    if (!res.ok) throw new Error(`HTTP_${res.status}`);
    return (await res.json()) as T;
  } catch (err) {
    if (callerSignal?.aborted) throw new Error('LINK_ABORTED');
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Permintaan ke API Chess.com melewati batas waktu (timeout).');
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
    callerSignal?.removeEventListener('abort', onCallerAbort);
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
  signal?: AbortSignal;
  onProgress?: (stage: string) => void;
}): Promise<ResolveGameLinkResult> {
  const signal = params.signal;
  const parsedRes = parseChessComGameUrl(params.rawUrl);
  if (!parsedRes.ok) {
    return {
      ok: false,
      needsUsername: false,
      looksLikePgn: parsedRes.looksLikePgn,
      isProfileLink: parsedRes.isProfileLink,
      error: parsedRes.error,
    };
  }
  const parsed = parsedRes.data;

  // Parse explicit username override first so cache hits honor the requested perspective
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

  // 1. Check recent link review history first (instant if PGN is stored & matches override if given)
  const savedHistory = loadRecentLinkReviews();
  const historyHit = savedHistory.find(
    (item) =>
      matchesRawGameId(item.game.url, parsed.gameId, parsed.gameType) &&
      Boolean(item.game.pgn) &&
      (!explicitUsername || item.displayUsername.toLowerCase() === explicitUsername)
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

  // 2. Check scouting cache (instant if already scouted & matches override if given)
  const cachedHit = findCachedScoutedGameById(parsed.gameId, parsed.gameType);
  if (
    cachedHit &&
    (!explicitUsername || cachedHit.displayUsername.toLowerCase() === explicitUsername)
  ) {
    return {
      ok: true,
      game: cachedHit.game,
      displayUsername: cachedHit.displayUsername,
      resolvedFrom: 'cache',
      matchedUsername: cachedHit.displayUsername,
    };
  }

  // 3. Build prioritized candidate username list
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
  for (const hint of parsed.usernameHints) {
    addCandidate(hint, 6, false);
  }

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
  let lastNetworkError: string | null = null;
  let hadAnySuccessfulProbe = false;

  for (const cand of candidates) {
    if (signal?.aborted) {
      throw new Error('LINK_ABORTED');
    }
    try {
      let archiveUrls: string[];
      if (ymMatch) {
        archiveUrls = [
          `${CHESS_COM_API_BASE}/player/${encodeURIComponent(cand.username)}/games/${ymMatch[1]}/${ymMatch[2]}`,
        ];
      } else {
        params.onProgress?.(`Mengambil daftar arsip akun "${cand.username}"...`);
        const archPayload = await fetchJsonWithTimeout<{ archives?: string[] }>(
          `${CHESS_COM_API_BASE}/player/${encodeURIComponent(cand.username)}/games/archives`,
          13000,
          signal
        );
        hadAnySuccessfulProbe = true;
        const all = archPayload.archives ?? [];
        // Search newest monthly archives first
        archiveUrls = all.slice(-cand.maxArchives).reverse();
      }

      for (let i = 0; i < archiveUrls.length; i++) {
        if (signal?.aborted) throw new Error('LINK_ABORTED');
        const archiveUrl = archiveUrls[i];
        const ymLabel = archiveUrl.match(/\/(\d{4})\/(\d{2})$/)
          ? archiveUrl.slice(-7)
          : `${i + 1}/${archiveUrls.length}`;
        params.onProgress?.(
          `Mencari partai #${parsed.gameId} di arsip ${cand.username} (${ymLabel})...`
        );

        const monthPayload = await fetchJsonWithTimeout<{ games?: RawChessComGame[] }>(
          archiveUrl,
          15000,
          signal
        );
        hadAnySuccessfulProbe = true;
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
          if (!signal?.aborted) {
            saveRecentScoutedUsername(built.displayUsername);
          }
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
      if (err instanceof Error && err.message === 'LINK_ABORTED') {
        throw err;
      }
      if (err instanceof Error && err.message === 'CHESS_COM_404' && cand.isExplicit) {
        if (ymMatch) {
          return {
            ok: false,
            needsUsername: false,
            parsed,
            error: `Tidak ada arsip partai pada bulan ${ymMatch[1]}-${ymMatch[2]} untuk akun "${cand.username}". Coba ubah Bulan & Tahun atau periksa username pemain.`,
          };
        }
        return {
          ok: false,
          needsUsername: true,
          parsed,
          error: `Akun Chess.com "${cand.username}" tidak ditemukan. Periksa ejaan username pemain.`,
        };
      }
      if (err instanceof Error && err.message === 'CHESS_COM_410' && cand.isExplicit) {
        return {
          ok: false,
          needsUsername: true,
          parsed,
          error: `Akun Chess.com "${cand.username}" sudah ditutup permanen (HTTP 410). Gunakan tab "Tempel PGN" jika kamu memiliki salinan PGN-nya.`,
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
      if (
        err instanceof Error &&
        err.message !== 'CHESS_COM_404' &&
        err.message !== 'CHESS_COM_410'
      ) {
        lastNetworkError = err.message;
      }
    }
  }

  if (!hadAnySuccessfulProbe && lastNetworkError) {
    return {
      ok: false,
      needsUsername: false,
      parsed,
      error: lastNetworkError,
    };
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
  else if (chess.isCheckmate()) {
    // Derive winner from checkmated side when PGN lacks a [Result] tag
    outcome = chess.turn() === 'b' ? 'win' : 'loss';
  }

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
  const httpLink =
    sourceLink && /^https?:\/\//i.test(sourceLink) ? sourceLink : '';
  const uniqueLocalId = `pgn-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  const game: ScoutedGame = {
    id: httpLink || uniqueLocalId,
    url: httpLink,
    endTimeUnix,
    timeClass: inferTimeClassFromPgnControl(headers.TimeControl),
    timeControl: headers.TimeControl || '-',
    rated: true,
    playerColor: 'w',
    playerRating: whiteElo,
    opponentUsername: blackName,
    opponentRating: blackElo,
    outcome,
    playerResultCode: outcome === 'win' ? 'win' : outcome === 'loss' ? (chess.isCheckmate() ? 'checkmated' : 'resigned') : 'agreed',
    opponentResultCode: outcome === 'loss' ? 'win' : outcome === 'win' ? (chess.isCheckmate() ? 'checkmated' : 'resigned') : 'agreed',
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
  const hasRealUrl = Boolean(item.game.url && /^https?:\/\//i.test(item.game.url));
  const existing = loadRecentLinkReviews().filter((x) => {
    if (x.id === item.id) return false;
    if (hasRealUrl && item.source === 'link' && x.game.url === item.game.url) return false;
    return true;
  });
  const next = [item, ...existing].slice(0, MAX_LINK_REVIEWS);

  // Evict oldest entries on QuotaExceededError instead of stripping PGNs from local pasted PGNs
  for (let cap = next.length; cap >= 1; cap--) {
    try {
      localStorage.setItem(LINK_REVIEW_HISTORY_KEY, JSON.stringify(next.slice(0, cap)));
      return next.slice(0, cap);
    } catch {
      // Retry with fewer entries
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
