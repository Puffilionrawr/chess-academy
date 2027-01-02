import type {
  AccountStatusInfo,
  AccuracySource,
  ChessComTimeClass,
  ColorSplitStat,
  DeepFairPlayScanResult,
  GameOutcome,
  LocalGameReviewAccuracy,
  OpeningStat,
  RatingPoint,
  ScoutedGame,
  Scouting30DaySummary,
  ScoutingPlayerProfile,
  ScoutingReport,
  StockfishPhaseScanResult,
  TerminationBreakdown,
  TerminationCategory,
  TimeClass30DayTrend,
  TimeClassAllTimeStat,
  WeaknessFinding,
} from '../types/scouting';

import { loadSettings } from '../utils/storage';
import {
  idbGetAllScoutingEntries,
  idbPutScoutingEntry,
} from '../utils/indexedDbStorage';
import { computeFairPlayScreening } from './fairPlayScreening';
import { extractPlayerCloningProfile } from './playerCloningBot';

export const DEFAULT_CHESS_COM_API_BASE = 'https://api.chess.com/pub';
const CACHE_STORAGE_KEY = 'karsa_catur_scouting_cache_v2';
const RECENT_USERS_KEY = 'karsa_catur_scouting_recent_v1';
const LOCAL_REVIEW_ACCURACY_KEY = 'karsa_catur_local_review_acc_v1';
const CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes
/** In-memory RAM cache holds up to 200 profiles (supports full Tournament Batch Mode without evicting Dossiers) */
const MAX_MEMORY_CACHED_PROFILES = 200;
/** Persistent localStorage cache stays compact (5 profiles) to respect browser 5 MB storage quota */
const MAX_CACHED_PROFILES = 5;
const MAX_RECENT_USERS = 8;
const MAX_LOCAL_ACCURACY_ENTRIES = 400;
const WINDOW_DAYS = 30;
export const SCOUTING_STATS_GAME_CAP = 150;
const MAX_ARCHIVE_FETCHES = 8;
const MAX_STORED_LOSS_PGNS = 10;
const MAX_PGN_MEMORY_ENTRIES = 500;

/**
 * Validates and normalizes an optional Chess.com PubAPI base / proxy URL.
 * Only permits `https://` URLs or local dev `http://localhost` / `http://127.0.0.1`.
 */
export function normalizeChessComApiBaseUrl(rawUrl: string | null | undefined): string | null {
  const trimmed = (rawUrl ?? '').trim().replace(/\/+$/, '');
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    const isHttps = parsed.protocol === 'https:';
    const isLocalHttp =
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
    if (!isHttps && !isLocalHttp) return null;
    return parsed.toString().replace(/\/+$/, '');
  } catch {
    return null;
  }
}

/**
 * Resolves the active Chess.com PubAPI base URL in priority order:
 * 1. User-configured Proxy URL in Pengaturan (`settings.chessComApiProxyUrl`)
 * 2. Build-time environment variable (`VITE_CHESS_COM_API_BASE`)
 * 3. Official Chess.com PubAPI (`https://api.chess.com/pub`)
 */
export function getChessComApiBaseUrl(): string {
  try {
    const fromSettings = normalizeChessComApiBaseUrl(loadSettings().chessComApiProxyUrl);
    if (fromSettings) return fromSettings;
  } catch {
    // Node/tsx unit test environments without localStorage fall through cleanly
  }
  const envMap =
    typeof import.meta !== 'undefined'
      ? (import.meta as unknown as { env?: Record<string, string | undefined> }).env
      : undefined;
  const envBase = envMap?.VITE_CHESS_API_PROXY_URL ?? envMap?.VITE_CHESS_COM_API_BASE;
  const fromEnv = normalizeChessComApiBaseUrl(envBase);
  return fromEnv ?? DEFAULT_CHESS_COM_API_BASE;
}

/**
 * Formats clear Indonesian error messages for Chess.com PubAPI HTTP status codes
 * so users never see cryptic raw strings like "HTTP 502" or "HTTP 403".
 */
export function formatChessComHttpErrorMessage(statusCode: number, username?: string): string {
  const userLabel = username ? ` untuk "${username}"` : '';
  if (statusCode === 403) {
    return `Akses ditolak oleh API Chess.com (HTTP 403)${userLabel}. Jaringan atau browser sedang dibatasi — coba tunggu sejenak, ganti jaringan, atau pasang Proxy API Chess.com opsional di Pengaturan.`;
  }
  if (statusCode === 404) {
    return username
      ? `Username Chess.com "${username}" tidak ditemukan (HTTP 404). Pastikan ejaan username atau tautan profil sudah benar.`
      : 'Data akun Chess.com tidak ditemukan (HTTP 404). Pastikan ejaan username sudah benar.';
  }
  if (statusCode === 410) {
    return `Akun Chess.com${userLabel} sudah ditutup atau dihapus permanen oleh Chess.com (HTTP 410).`;
  }
  if (statusCode === 429) {
    return 'Permintaan sementara dibatasi oleh Chess.com (HTTP 429 · Rate Limit). Tunggu beberapa detik lalu coba lagi.';
  }
  if (statusCode >= 500 && statusCode <= 599) {
    return `Server API Chess.com sedang mengalami gangguan sementara (HTTP ${statusCode}). Coba muat ulang beberapa saat lagi.`;
  }
  return `Permintaan ke API Chess.com gagal (HTTP ${statusCode}). Periksa koneksi internetmu lalu coba lagi.`;
}

export function rewriteChessComApiUrl(rawUrl: string, apiBase = getChessComApiBaseUrl()): string {
  if (apiBase === DEFAULT_CHESS_COM_API_BASE) return rawUrl;
  const normalizedDefault = DEFAULT_CHESS_COM_API_BASE;
  if (rawUrl.startsWith(`${normalizedDefault}/`)) {
    return `${apiBase}${rawUrl.slice(normalizedDefault.length)}`;
  }
  return rawUrl;
}

export class ScoutingHttpError extends Error {
  public readonly statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.name = 'ScoutingHttpError';
    this.statusCode = statusCode;
  }
}

const memoryCache = new Map<string, { expiresAt: number; report: ScoutingReport }>();
/** Bounded in-memory PGN lookup keyed by game URL/id so every recent game is reviewable without unbounded RAM growth */
const pgnMemoryStore = new Map<string, string>();

function setPgnMemory(key: string, pgn: string): void {
  if (!key || !pgn) return;
  if (pgnMemoryStore.has(key)) {
    pgnMemoryStore.delete(key);
  }
  pgnMemoryStore.set(key, pgn);
  while (pgnMemoryStore.size > MAX_PGN_MEMORY_ENTRIES) {
    const oldest = pgnMemoryStore.keys().next().value;
    if (oldest === undefined) break;
    pgnMemoryStore.delete(oldest);
  }
}

function setMemoryCacheEntry(username: string, report: ScoutingReport, expiresAt?: number): void {
  const key = username.toLowerCase();
  if (memoryCache.has(key)) {
    memoryCache.delete(key);
  }
  memoryCache.set(key, {
    expiresAt: expiresAt ?? Date.now() + CACHE_TTL_MS,
    report,
  });
  const now = Date.now();
  for (const [k, v] of memoryCache.entries()) {
    if (v.expiresAt <= now) memoryCache.delete(k);
  }
  while (memoryCache.size > MAX_MEMORY_CACHED_PROFILES) {
    const oldest = memoryCache.keys().next().value;
    if (oldest === undefined) break;
    memoryCache.delete(oldest);
  }
}

/**
 * Returns true if `rawUsername` already has a non-expired 15-minute scouting report
 * in either RAM cache or localStorage cache (allows zero-delay cache hits in Batch Mode).
 */
export function hasFreshScoutingCache(rawUsername: string): boolean {
  const key = rawUsername.trim().toLowerCase();
  if (!key) return false;
  const memHit = memoryCache.get(key);
  if (memHit && memHit.expiresAt > Date.now()) return true;
  return readPersistentCache(key) !== null;
}

/**
 * Hydrates active 15-minute scouting caches from IndexedDB (and migrates legacy localStorage cache once)
 * so cached dossiers survive page refreshes without bloating the 5 MB localStorage budget.
 */
export async function hydrateScoutingCacheFromIndexedDb(): Promise<void> {
  const now = Date.now();
  try {
    const idbEntries = await idbGetAllScoutingEntries();
    for (const entry of idbEntries) {
      if (entry && entry.username && entry.expiresAt > now && entry.report) {
        setMemoryCacheEntry(entry.username, { ...(entry.report as ScoutingReport), fromCache: true }, entry.expiresAt);
      }
    }
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(CACHE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as StoredCachePayload;
        const fresh = (parsed.entries ?? []).filter((e) => e.expiresAt > now);
        for (const e of fresh) {
          setMemoryCacheEntry(e.username, { ...e.report, fromCache: true }, e.expiresAt);
          await idbPutScoutingEntry({ username: e.username, expiresAt: e.expiresAt, report: e.report });
        }
        if (typeof indexedDB !== 'undefined') {
          localStorage.removeItem(CACHE_STORAGE_KEY);
        }
      }
    }
  } catch {
    // Non-fatal
  }
}

function safeHttpsUrl(raw: string | null | undefined, fallback: string): string {
  if (!raw) return fallback;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Ignore malformed URLs
  }
  return fallback;
}

function safeOptionalHttpsUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Ignore
  }
  return null;
}

function sanitizeMd(text: string): string {
  return text
    .replace(/\r?\n/g, ' ')
    .replace(/\|/g, '\\|')
    .replace(/[[\]<>]/g, (ch) => `\\${ch}`)
    .trim();
}

export const TIME_CLASS_LABELS: Record<ChessComTimeClass, string> = {
  rapid: 'Rapid',
  blitz: 'Blitz',
  bullet: 'Bullet',
  daily: 'Daily',
};

/**
 * Classifies Chess.com PubAPI `status` field into actionable account standing info.
 * Known API values: `basic`, `premium`, `mod`, `staff`, `closed`, `closed:fair_play_violations`,
 * `closed:abuse`, plus defensive handling for any other `closed:*` suffix.
 */
export function classifyChessComAccountStatus(
  rawStatus: string | null | undefined
): AccountStatusInfo {
  const normalized = (rawStatus ?? 'basic').trim().toLowerCase() || 'basic';

  if (
    normalized === 'closed:fair_play_violations' ||
    (normalized.startsWith('closed:') && normalized.includes('fair_play'))
  ) {
    return {
      kind: 'banned_fair_play',
      rawStatus: normalized,
      isClosedOrBanned: true,
      badgeLabel: 'Dibanned · Fair Play',
      title: 'Akun Dibanned: Pelanggaran Fair Play',
      description:
        'Akun ini ditutup permanen oleh Chess.com karena melanggar kebijakan Fair Play (misalnya penggunaan bantuan engine, bantuan pihak luar, atau manipulasi rating). Statistik dan akurasi akun ini perlu dibaca dengan hati-hati.',
      severity: 'danger',
    };
  }

  if (
    normalized === 'closed:abuse' ||
    (normalized.startsWith('closed:') && normalized.includes('abuse'))
  ) {
    return {
      kind: 'banned_abuse',
      rawStatus: normalized,
      isClosedOrBanned: true,
      badgeLabel: 'Dibanned · Abuse',
      title: 'Akun Dibanned: Pelanggaran Komunitas / Abuse',
      description:
        'Akun ini ditutup oleh Chess.com karena pelanggaran pedoman komunitas atau sportivitas (misalnya perilaku kasar di chat, pelecehan, atau pelanggaran aturan akun).',
      severity: 'danger',
    };
  }

  if (normalized === 'closed' || normalized.startsWith('closed:')) {
    const suffix = normalized.startsWith('closed:')
      ? normalized.slice('closed:'.length).replace(/_/g, ' ')
      : null;
    return {
      kind: 'closed',
      rawStatus: normalized,
      isClosedOrBanned: true,
      badgeLabel: 'Akun Ditutup (Closed)',
      title: suffix
        ? `Akun Ditutup di Chess.com (${suffix})`
        : 'Akun Ditutup (Closed) di Chess.com',
      description:
        'Akun ini berstatus ditutup (closed) di Chess.com. Penutupan dengan kode ini dapat terjadi karena penutupan sukarela oleh pemilik akun maupun tindakan administratif non-Fair Play.',
      severity: 'warning',
    };
  }

  const activeLabelMap: Record<string, string> = {
    premium: 'Premium',
    mod: 'Moderator',
    staff: 'Staff Chess.com',
    basic: 'Aktif',
  };

  return {
    kind: 'active',
    rawStatus: normalized,
    isClosedOrBanned: false,
    badgeLabel: activeLabelMap[normalized] ?? 'Aktif',
    title: `Akun Aktif (${activeLabelMap[normalized] ?? normalized})`,
    description: 'Akun dalam kondisi aktif di Chess.com.',
    severity: 'neutral',
  };
}

const DRAW_RESULTS = new Set([
  'agreed',
  'repetition',
  'stalemate',
  'insufficient',
  '50move',
  'timevsinsufficient',
]);

const LOSS_RESULTS = new Set([
  'checkmated',
  'resigned',
  'timeout',
  'abandoned',
  'lose',
  'kingofthehill',
  'threecheck',
  'bughousepartnerlose',
]);

interface RawChessComPlayer {
  username?: string;
  url?: string;
  name?: string;
  title?: string;
  avatar?: string;
  country?: string;
  league?: string;
  status?: string;
  followers?: number;
  joined?: number;
  last_online?: number;
}

interface RawTimeClassStat {
  last?: { rating?: number; date?: number; rd?: number };
  best?: { rating?: number; date?: number; game?: string };
  record?: { win?: number; loss?: number; draw?: number };
}

interface RawChessComStats {
  chess_rapid?: RawTimeClassStat;
  chess_blitz?: RawTimeClassStat;
  chess_bullet?: RawTimeClassStat;
  chess_daily?: RawTimeClassStat;
  tactics?: { highest?: { rating?: number } };
  puzzle_rush?: { best?: { score?: number } };
}

export interface RawChessComGame {
  url?: string;
  pgn?: string;
  time_control?: string;
  end_time?: number;
  rated?: boolean;
  time_class?: string;
  rules?: string;
  eco?: string;
  tournament?: string;
  accuracies?: { white?: number; black?: number };
  white?: { username?: string; rating?: number; result?: string };
  black?: { username?: string; rating?: number; result?: string };
  /** Internal tag attached during archive fetch so cached games can re-hydrate PGN on demand */
  _archiveUrl?: string;
}

export type ParseUsernameResult =
  | { ok: true; username: string }
  | { ok: false; error: string };

/**
 * Extracts and normalizes a Chess.com username from either a raw username
 * (e.g. "TheGreatTomo", "@thegreattomo") or a Chess.com profile/stats URL
 * (e.g. "https://www.chess.com/member/thegreattomo").
 */
export function parseChessComInput(rawInput: string): ParseUsernameResult {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {
      ok: false,
      error: 'Masukkan username atau tautan profil Chess.com terlebih dahulu.',
    };
  }

  let candidate = trimmed;

  const looksLikeUrl =
    /^https?:\/\//i.test(trimmed) ||
    /(?:^|\.)chess\.com\//i.test(trimmed);

  if (looksLikeUrl) {
    const normalizedUrl = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    try {
      const parsed = new URL(normalizedUrl);
      const host = parsed.hostname.toLowerCase();
      if (host !== 'chess.com' && !host.endsWith('.chess.com')) {
        return {
          ok: false,
          error: 'Tautan harus berasal dari domain chess.com (contoh: https://www.chess.com/member/thegreattomo).',
        };
      }

      const segments = parsed.pathname
        .split('/')
        .map((s) => decodeURIComponent(s).trim())
        .filter(Boolean);

      const memberIdx = segments.findIndex((s) => s.toLowerCase() === 'member');
      if (memberIdx !== -1 && segments[memberIdx + 1]) {
        candidate = segments[memberIdx + 1];
      } else if (
        segments.length >= 4 &&
        segments[0].toLowerCase() === 'stats' &&
        segments[3]
      ) {
        // e.g. /stats/live/rapid/thegreattomo
        candidate = segments[3];
      } else if (segments[0]?.toLowerCase() === 'players') {
        return {
          ok: false,
          error: 'Tautan /players/ menggunakan nama asli, bukan username. Gunakan tautan /member/username atau ketik username langsung.',
        };
      } else {
        return {
          ok: false,
          error: 'Format tautan Chess.com tidak dikenali. Gunakan format https://www.chess.com/member/username.',
        };
      }
    } catch {
      return {
        ok: false,
        error: 'Tautan tidak valid. Masukkan username atau tautan profil Chess.com yang benar.',
      };
    }
  } else {
    candidate = candidate.replace(/^@+/, '').replace(/\/+$/, '');
  }

  const normalized = candidate.toLowerCase();
  if (!/^[a-z0-9][a-z0-9_-]{1,31}$/.test(normalized)) {
    return {
      ok: false,
      error: `Username "${candidate}" tidak valid. Username Chess.com hanya boleh berisi huruf, angka, garis bawah (_), atau tanda hubung (-).`,
    };
  }

  return { ok: true, username: normalized };
}

/**
 * Formats account age from a Unix timestamp (seconds) into concise Indonesian text.
 */
export function formatAccountAge(
  joinedUnix: number,
  nowMs: number = Date.now()
): { label: string; days: number } {
  const joinedMs = joinedUnix * 1000;
  const diffMs = Math.max(0, nowMs - joinedMs);
  const days = Math.floor(diffMs / 86_400_000);

  const years = Math.floor(days / 365);
  const remainingDaysAfterYears = days % 365;
  const months = Math.floor(remainingDaysAfterYears / 30);

  if (years >= 1) {
    return {
      label: months > 0 ? `${years} tahun ${months} bulan` : `${years} tahun`,
      days,
    };
  }
  if (months >= 1) {
    const remDays = remainingDaysAfterYears % 30;
    return {
      label: remDays > 0 ? `${months} bulan ${remDays} hari` : `${months} bulan`,
      days,
    };
  }
  return {
    label: `${Math.max(1, days)} hari`,
    days,
  };
}

/**
 * Extracts a PGN header tag value such as [ECO "C60"].
 */
export function extractPgnHeader(pgn: string | undefined, tag: string): string | null {
  if (!pgn) return null;
  const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = pgn.match(new RegExp(`\\[${escaped}\\s+"([^"]*)"\\]`));
  return match ? match[1].trim() : null;
}

/**
 * Normalizes a Chess.com ECO opening URL into a clean readable opening family name
 * by stripping trailing move-sequence suffixes (e.g. "-4.O-O-a6-5.Ba4" or "-2...Nf6").
 */
export function normalizeChessComOpeningName(
  ecoUrl?: string | null,
  pgn?: string
): { eco: string; name: string } {
  const eco = extractPgnHeader(pgn, 'ECO') || '-';
  const rawUrl = ecoUrl || extractPgnHeader(pgn, 'ECOUrl') || '';

  if (rawUrl) {
    const match = rawUrl.match(/\/openings\/([^?#]+)/i);
    if (match?.[1]) {
      let slug: string;
      try {
        slug = decodeURIComponent(match[1]);
      } catch {
        slug = match[1];
      }
      // Strip move notation suffix such as "-4.O-O-a6-5.Ba4", "-3...Bf5", "-2.Nf3-Nc6"
      slug = slug.replace(/-\d+\.{1,3}.*$/, '');
      // Strip trailing standalone move tokens if any remain
      slug = slug.replace(/-(?:[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8]|O-O(?:-O)?)+$/, '');
      const cleaned = slug
        .replace(/-+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (cleaned.length >= 3) {
        return { eco, name: cleaned };
      }
    }
  }

  if (eco !== '-') {
    return { eco, name: `Pembukaan ECO ${eco}` };
  }

  return { eco: '-', name: 'Tidak Teridentifikasi' };
}

/**
 * Estimates full move count from a PGN movetext string cleanly without expensive full replay.
 */
export function countFullMovesFromPgn(pgn?: string): number {
  if (!pgn) return 0;
  // Remove quoted header lines even if header values include brackets like [Event "Blitz [U1600]"]
  const moveSection = pgn.replace(/^\s*\[[A-Za-z0-9_]+\s+"(?:\\.|[^"\\])*"\]\s*$/gm, '').trim();
  if (!moveSection) return 0;
  // Remove comments like {[%clk 0:04:59.8]}
  const stripped = moveSection.replace(/\{[^}]*\}/g, ' ');
  let maxMove = 0;
  const regex = /\b(\d+)\./g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(stripped)) !== null) {
    const num = parseInt(m[1], 10);
    if (num > maxMove && num < 400) {
      maxMove = num;
    }
  }
  return maxMove;
}

function classifyTermination(
  outcome: GameOutcome,
  playerCode: string,
  opponentCode: string
): { category: TerminationCategory; label: string } {
  if (outcome === 'draw') {
    const drawMap: Record<string, string> = {
      agreed: 'Remis (Kesepakatan)',
      repetition: 'Remis (Pengulangan 3x)',
      stalemate: 'Remis (Pat / Stalemate)',
      insufficient: 'Remis (Materi Tidak Cukup)',
      '50move': 'Remis (Aturan 50 Langkah)',
      timevsinsufficient: 'Remis (Waktu vs Materi)',
    };
    return {
      category: 'draw',
      label: drawMap[playerCode] ?? drawMap[opponentCode] ?? 'Remis',
    };
  }

  const losingCode = outcome === 'win' ? opponentCode : playerCode;
  switch (losingCode) {
    case 'checkmated':
      return { category: 'checkmate', label: 'Skakmat' };
    case 'resigned':
      return { category: 'resigned', label: 'Menyerah' };
    case 'timeout':
      return { category: 'timeout', label: 'Habis Waktu' };
    case 'abandoned':
      return { category: 'abandoned', label: 'Ditinggalkan' };
    default:
      return { category: 'other', label: losingCode || 'Lainnya' };
  }
}

function emptyColorSplit(): ColorSplitStat {
  return { games: 0, wins: 0, losses: 0, draws: 0, winRate: 0 };
}

function finalizeColorSplit(stat: ColorSplitStat): ColorSplitStat {
  return {
    ...stat,
    winRate: stat.games > 0 ? round1((stat.wins / stat.games) * 100) : 0,
  };
}

function emptyTerminationBreakdown(): TerminationBreakdown {
  return { checkmate: 0, resigned: 0, timeout: 0, abandoned: 0, other: 0 };
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function isSupportedTimeClass(value: string | undefined): value is ChessComTimeClass {
  return value === 'rapid' || value === 'blitz' || value === 'bullet' || value === 'daily';
}

/**
 * Selects archive URLs from Chess.com `/games/archives` that overlap the last `windowDays` days.
 */
export function selectRelevantArchiveUrls(
  archiveUrls: string[],
  nowMs: number = Date.now(),
  windowDays: number = WINDOW_DAYS
): string[] {
  if (archiveUrls.length === 0) return [];
  const cutoffDate = new Date(nowMs - windowDays * 86_400_000);
  const cutoffYm = cutoffDate.getUTCFullYear() * 100 + (cutoffDate.getUTCMonth() + 1);

  const matched = archiveUrls.filter((url) => {
    const match = url.match(/\/(\d{4})\/(\d{2})\/?$/);
    if (!match) return false;
    const ym = parseInt(match[1], 10) * 100 + parseInt(match[2], 10);
    return ym >= cutoffYm;
  });

  // Safety cap to max 3 monthly archives (covers any 30-day window including Feb boundaries)
  return matched.slice(-3);
}

/**
 * Pure deterministic aggregator: transforms raw Chess.com profile, stats, and recent games
 * into a complete ScoutingReport with opening statistics, trends, and verified weaknesses.
 */
export function buildScoutingReport(params: {
  username: string;
  rawPlayer: RawChessComPlayer;
  rawStats: RawChessComStats;
  rawGames: RawChessComGame[];
  nowMs?: number;
}): ScoutingReport {
  const nowMs = params.nowMs ?? Date.now();
  const nowUnix = Math.floor(nowMs / 1000);
  const cutoffUnix = nowUnix - WINDOW_DAYS * 86_400;
  const targetUser = params.username.toLowerCase();

  // 1. Profile
  const fallbackProfileUrl = `https://www.chess.com/member/${encodeURIComponent(targetUser)}`;
  const profileUrl = safeHttpsUrl(params.rawPlayer.url, fallbackProfileUrl);
  const displayFromUrl = profileUrl.match(/\/member\/([^/?#]+)/i)?.[1];
  const displayUsername = displayFromUrl || params.rawPlayer.username || targetUser;
  const countryCode = params.rawPlayer.country?.match(/\/country\/([A-Z]{2})$/i)?.[1]?.toUpperCase() ?? null;
  const joinedUnix = params.rawPlayer.joined ?? nowUnix;
  const age = formatAccountAge(joinedUnix, nowMs);

  const profile: ScoutingPlayerProfile = {
    username: targetUser,
    displayUsername,
    name: params.rawPlayer.name?.trim() || null,
    title: params.rawPlayer.title?.trim() || null,
    avatar: safeOptionalHttpsUrl(params.rawPlayer.avatar),
    profileUrl,
    countryCode,
    league: params.rawPlayer.league?.trim() || null,
    status: params.rawPlayer.status || 'basic',
    followers: params.rawPlayer.followers ?? 0,
    joinedUnix,
    lastOnlineUnix: params.rawPlayer.last_online ?? null,
    accountAgeLabel: age.label,
    accountAgeDays: age.days,
  };

  // 2. All-time stats
  const allTimeStats: Partial<Record<ChessComTimeClass, TimeClassAllTimeStat>> = {};
  const statPairs: Array<[ChessComTimeClass, RawTimeClassStat | undefined]> = [
    ['rapid', params.rawStats.chess_rapid],
    ['blitz', params.rawStats.chess_blitz],
    ['bullet', params.rawStats.chess_bullet],
    ['daily', params.rawStats.chess_daily],
  ];

  for (const [tc, raw] of statPairs) {
    if (!raw?.last?.rating) continue;
    const win = raw.record?.win ?? 0;
    const loss = raw.record?.loss ?? 0;
    const draw = raw.record?.draw ?? 0;
    const total = win + loss + draw;
    allTimeStats[tc] = {
      timeClass: tc,
      currentRating: raw.last.rating,
      bestRating: raw.best?.rating ?? null,
      bestDateUnix: raw.best?.date ?? null,
      bestGameUrl: raw.best?.game ?? null,
      rd: raw.last.rd ?? null,
      win,
      loss,
      draw,
      total,
      winRate: total > 0 ? round1((win / total) * 100) : 0,
    };
  }

  const tacticsHighest = params.rawStats.tactics?.highest?.rating ?? null;
  const puzzleRushBest = params.rawStats.puzzle_rush?.best?.score ?? null;

  // 3. Filter & normalize standard games (stats use up to 150 newest games; review history keeps union of last 30 days OR 150 newest games)
  const seenUrls = new Set<string>();
  let excludedVariantGames = 0;
  const allNormalizedGames: ScoutedGame[] = [];

  for (let i = 0; i < params.rawGames.length; i++) {
    const g = params.rawGames[i];
    const endTime = g.end_time ?? 0;

    const dedupeKey = g.url || `${endTime}-${g.white?.username}-${g.black?.username}-${i}`;
    if (seenUrls.has(dedupeKey)) continue;
    seenUrls.add(dedupeKey);

    if (g.rules && g.rules !== 'chess') {
      excludedVariantGames += 1;
      continue;
    }
    if (!isSupportedTimeClass(g.time_class)) {
      excludedVariantGames += 1;
      continue;
    }

    const whiteUser = (g.white?.username || '').toLowerCase();
    const blackUser = (g.black?.username || '').toLowerCase();
    let playerColor: 'w' | 'b';
    if (whiteUser === targetUser) {
      playerColor = 'w';
    } else if (blackUser === targetUser) {
      playerColor = 'b';
    } else {
      continue;
    }

    const playerSide = playerColor === 'w' ? g.white : g.black;
    const oppSide = playerColor === 'w' ? g.black : g.white;
    const playerCode = (playerSide?.result || '').toLowerCase();
    const oppCode = (oppSide?.result || '').toLowerCase();

    let outcome: GameOutcome;
    if (playerCode === 'win') {
      outcome = 'win';
    } else if (DRAW_RESULTS.has(playerCode) || DRAW_RESULTS.has(oppCode)) {
      outcome = 'draw';
    } else if (LOSS_RESULTS.has(playerCode) || oppCode === 'win') {
      outcome = 'loss';
    } else {
      outcome = 'draw';
    }

    const term = classifyTermination(outcome, playerCode, oppCode);
    const opening = normalizeChessComOpeningName(g.eco, g.pgn);
    const moveCount = countFullMovesFromPgn(g.pgn);
    const playerAccuracy =
      playerColor === 'w'
        ? typeof g.accuracies?.white === 'number'
          ? round1(g.accuracies.white)
          : null
        : typeof g.accuracies?.black === 'number'
        ? round1(g.accuracies.black)
        : null;
    const opponentAccuracy =
      playerColor === 'w'
        ? typeof g.accuracies?.black === 'number'
          ? round1(g.accuracies.black)
          : null
        : typeof g.accuracies?.white === 'number'
        ? round1(g.accuracies.white)
        : null;

    const pgnTournamentMatch = g.pgn?.match(/\[Tournament\s+"([^"]+)"\]/i);
    const pgnEventTournament = Boolean(
      g.pgn && /\[Event\s+"[^"]*(tournament|arena|swiss|championship)[^"]*"\]/i.test(g.pgn)
    );
    const tournamentUrl = safeOptionalHttpsUrl(g.tournament ?? pgnTournamentMatch?.[1]);
    const isTournament = Boolean(g.tournament || pgnTournamentMatch || pgnEventTournament);

    if (g.pgn) {
      setPgnMemory(dedupeKey, g.pgn);
      if (g.url) {
        setPgnMemory(g.url, g.pgn);
      }
    }

    allNormalizedGames.push({
      id: dedupeKey,
      url: safeHttpsUrl(g.url, profileUrl),
      endTimeUnix: endTime,
      timeClass: g.time_class,
      timeControl: g.time_control || '-',
      rated: Boolean(g.rated),
      playerColor,
      playerRating: playerSide?.rating ?? 0,
      opponentUsername: oppSide?.username || 'Lawan',
      opponentRating: oppSide?.rating ?? 0,
      outcome,
      playerResultCode: playerCode,
      opponentResultCode: oppCode,
      terminationCategory: term.category,
      terminationLabel: term.label,
      eco: opening.eco,
      openingName: opening.name,
      moveCount,
      playerAccuracy,
      opponentAccuracy,
      accuracySource: playerAccuracy !== null ? 'chesscom' : null,
      isTournament,
      tournamentUrl,
      archiveUrl: g._archiveUrl,
      pgn: g.pgn,
    });
  }

  // Sort newest-first so we can slice exact 150-game stats pool AND union (30-day OR 150-game) review history
  allNormalizedGames.sort((a, b) => b.endTimeUnix - a.endTimeUnix);

  const historyGames: ScoutedGame[] = allNormalizedGames.filter(
    (g, idx) => idx < SCOUTING_STATS_GAME_CAP || g.endTimeUnix >= cutoffUnix
  );
  const statsGamesNewestFirst: ScoutedGame[] = allNormalizedGames.slice(0, SCOUTING_STATS_GAME_CAP);

  // Chronological order (oldest -> newest) for trend & streak calculations across the 150-game stats pool
  const normalizedGames: ScoutedGame[] = [...statsGamesNewestFirst].reverse();

  let wins = 0;
  let losses = 0;
  let draws = 0;
  const whiteStats = emptyColorSplit();
  const blackStats = emptyColorSplit();
  const vsHigherRated = emptyColorSplit();
  const vsLowerRated = emptyColorSplit();
  const lossBreakdown = emptyTerminationBreakdown();
  const winBreakdown = emptyTerminationBreakdown();

  let accuracySum = 0;
  let accuracyCount = 0;
  let totalMovesSum = 0;
  let movesCounted = 0;
  let winMovesSum = 0;
  let winMovesCount = 0;
  let lossMovesSum = 0;
  let lossMovesCount = 0;
  let shortLossesCount = 0;
  let longLossesCount = 0;

  let curWinStreak = 0;
  let longestWinStreak = 0;
  let curLossStreak = 0;
  let longestLossStreak = 0;
  let tiltRunCount = 0;
  let lastLossEndUnix = 0;
  let tiltClusters = 0;
  let tiltClusterCounted = false;

  const openingAccum = new Map<
    string,
    {
      eco: string;
      name: string;
      color: 'w' | 'b';
      games: number;
      wins: number;
      losses: number;
      draws: number;
      oppRatingSum: number;
    }
  >();

  const gamesByTimeClass: Record<ChessComTimeClass, ScoutedGame[]> = {
    rapid: [],
    blitz: [],
    bullet: [],
    daily: [],
  };

  for (const g of normalizedGames) {
    gamesByTimeClass[g.timeClass].push(g);

    const colorBucket = g.playerColor === 'w' ? whiteStats : blackStats;
    colorBucket.games += 1;

    const ratingDiff = g.opponentRating - g.playerRating;
    const matchupBucket =
      g.opponentRating > 0 && g.playerRating > 0
        ? ratingDiff >= 50
          ? vsHigherRated
          : ratingDiff <= -50
          ? vsLowerRated
          : null
        : null;
    if (matchupBucket) matchupBucket.games += 1;

    if (g.playerAccuracy !== null) {
      accuracySum += g.playerAccuracy;
      accuracyCount += 1;
    }

    if (g.moveCount > 0) {
      totalMovesSum += g.moveCount;
      movesCounted += 1;
    }

    if (g.outcome === 'win') {
      wins += 1;
      colorBucket.wins += 1;
      if (matchupBucket) matchupBucket.wins += 1;
      if (g.moveCount > 0) {
        winMovesSum += g.moveCount;
        winMovesCount += 1;
      }
      if (g.terminationCategory === 'checkmate') winBreakdown.checkmate += 1;
      else if (g.terminationCategory === 'resigned') winBreakdown.resigned += 1;
      else if (g.terminationCategory === 'timeout') winBreakdown.timeout += 1;
      else if (g.terminationCategory === 'abandoned') winBreakdown.abandoned += 1;
      else winBreakdown.other += 1;

      curWinStreak += 1;
      if (curWinStreak > longestWinStreak) longestWinStreak = curWinStreak;
      curLossStreak = 0;
      tiltRunCount = 0;
      tiltClusterCounted = false;
    } else if (g.outcome === 'loss') {
      losses += 1;
      colorBucket.losses += 1;
      if (matchupBucket) matchupBucket.losses += 1;
      if (g.moveCount > 0) {
        lossMovesSum += g.moveCount;
        lossMovesCount += 1;
        if (g.moveCount <= 20) shortLossesCount += 1;
        if (g.moveCount >= 40) longLossesCount += 1;
      }
      if (g.terminationCategory === 'checkmate') lossBreakdown.checkmate += 1;
      else if (g.terminationCategory === 'resigned') lossBreakdown.resigned += 1;
      else if (g.terminationCategory === 'timeout') lossBreakdown.timeout += 1;
      else if (g.terminationCategory === 'abandoned') lossBreakdown.abandoned += 1;
      else lossBreakdown.other += 1;

      curLossStreak += 1;
      if (curLossStreak > longestLossStreak) longestLossStreak = curLossStreak;
      curWinStreak = 0;

      // Tilt detection: consecutive losses within 20 minutes (1200s) of each other
      if (lastLossEndUnix > 0 && g.endTimeUnix - lastLossEndUnix <= 1200) {
        tiltRunCount += 1;
      } else {
        tiltRunCount = 1;
        tiltClusterCounted = false;
      }
      if (tiltRunCount >= 3 && !tiltClusterCounted) {
        tiltClusters += 1;
        tiltClusterCounted = true;
      }
      lastLossEndUnix = g.endTimeUnix;
    } else {
      draws += 1;
      colorBucket.draws += 1;
      if (matchupBucket) matchupBucket.draws += 1;
      curWinStreak = 0;
      curLossStreak = 0;
      tiltRunCount = 0;
      tiltClusterCounted = false;
    }

    // Group opening by color + ECO + cleaned opening name
    if (g.openingName !== 'Tidak Teridentifikasi') {
      const opKey = `${g.playerColor}::${g.eco}::${g.openingName}`;
      const existing = openingAccum.get(opKey) ?? {
        eco: g.eco,
        name: g.openingName,
        color: g.playerColor,
        games: 0,
        wins: 0,
        losses: 0,
        draws: 0,
        oppRatingSum: 0,
      };
      existing.games += 1;
      if (g.outcome === 'win') existing.wins += 1;
      else if (g.outcome === 'loss') existing.losses += 1;
      else existing.draws += 1;
      existing.oppRatingSum += g.opponentRating;
      openingAccum.set(opKey, existing);
    }
  }

  // Per time-class trends
  const trendsByTimeClass: Partial<Record<ChessComTimeClass, TimeClass30DayTrend>> = {};
  let primaryTimeClass: ChessComTimeClass | null = null;
  let maxGamesInClass = 0;

  for (const tc of ['rapid', 'blitz', 'bullet', 'daily'] as ChessComTimeClass[]) {
    const list = gamesByTimeClass[tc];
    if (list.length === 0) continue;

    if (list.length > maxGamesInClass) {
      maxGamesInClass = list.length;
      primaryTimeClass = tc;
    }

    const tcWins = list.filter((x) => x.outcome === 'win').length;
    const tcLosses = list.filter((x) => x.outcome === 'loss').length;
    const tcDraws = list.filter((x) => x.outcome === 'draw').length;

    const ratedOrValid = list.filter((x) => x.playerRating > 0);
    const points: RatingPoint[] = ratedOrValid.map((g) => ({
      gameId: g.id,
      endTimeUnix: g.endTimeUnix,
      rating: g.playerRating,
      outcome: g.outcome,
      opponentUsername: g.opponentUsername,
      opponentRating: g.opponentRating,
      gameUrl: g.url,
      openingName: g.openingName,
    }));

    const startRating = points[0]?.rating ?? allTimeStats[tc]?.currentRating ?? 0;
    const endRating = points[points.length - 1]?.rating ?? startRating;
    const peakRating = points.reduce((m, p) => Math.max(m, p.rating), startRating);
    const lowRating = points.reduce((m, p) => Math.min(m, p.rating), startRating);

    trendsByTimeClass[tc] = {
      timeClass: tc,
      gamesCount: list.length,
      wins: tcWins,
      losses: tcLosses,
      draws: tcDraws,
      winRate: round1((tcWins / list.length) * 100),
      startRating,
      endRating,
      ratingDelta: endRating - startRating,
      peakRating,
      lowRating,
      points,
    };
  }

  // Fallback primary time class from all-time stats if 0 games in last 30 days
  if (!primaryTimeClass) {
    let bestAllTimeTotal = -1;
    for (const tc of ['rapid', 'blitz', 'bullet', 'daily'] as ChessComTimeClass[]) {
      const st = allTimeStats[tc];
      if (st && st.total > bestAllTimeTotal) {
        bestAllTimeTotal = st.total;
        primaryTimeClass = tc;
      }
    }
  }

  const allOpeningStats: OpeningStat[] = Array.from(openingAccum.entries()).map(([key, v]) => ({
    key,
    eco: v.eco,
    name: v.name,
    color: v.color,
    games: v.games,
    wins: v.wins,
    losses: v.losses,
    draws: v.draws,
    winRate: round1((v.wins / v.games) * 100),
    scoreRate: round1(((v.wins + v.draws * 0.5) / v.games) * 100),
    avgOpponentRating: Math.round(v.oppRatingSum / v.games),
  }));

  const whiteOpenings = allOpeningStats
    .filter((o) => o.color === 'w')
    .sort((a, b) => b.games - a.games || b.winRate - a.winRate);

  const blackOpenings = allOpeningStats
    .filter((o) => o.color === 'b')
    .sort((a, b) => b.games - a.games || b.winRate - a.winRate);

  const vulnerableOpenings = allOpeningStats
    .filter((o) => o.games >= 3 && o.scoreRate <= 45)
    .sort((a, b) => a.scoreRate - b.scoreRate || b.games - a.games)
    .slice(0, 6);

  // Keep reviewable history games newest-first (union of last 30 days OR last 150 games)
  const trimmedGames: ScoutedGame[] = historyGames;
  const totalGames = normalizedGames.length;
  const statsDateStartUnix = normalizedGames.length > 0 ? normalizedGames[0].endTimeUnix : null;
  const statsDateEndUnix =
    normalizedGames.length > 0 ? normalizedGames[normalizedGames.length - 1].endTimeUnix : null;
  const historySpansBeyond30Days = historyGames.some((g) => g.endTimeUnix < cutoffUnix);

  const last30Days: Scouting30DaySummary = {
    windowDays: WINDOW_DAYS,
    statsSampleCap: SCOUTING_STATS_GAME_CAP,
    historyGamesCount: trimmedGames.length,
    historySpansBeyond30Days,
    statsDateStartUnix,
    statsDateEndUnix,
    totalGames,
    excludedVariantGames,
    wins,
    losses,
    draws,
    winRate: totalGames > 0 ? round1((wins / totalGames) * 100) : 0,
    whiteStats: finalizeColorSplit(whiteStats),
    blackStats: finalizeColorSplit(blackStats),
    avgAccuracy: accuracyCount > 0 ? round1(accuracySum / accuracyCount) : null,
    accuracySampleCount: accuracyCount,
    chessComAccuracyCount: accuracyCount,
    localEngineAccuracyCount: 0,
    lossBreakdown,
    winBreakdown,
    avgMovesAll: movesCounted > 0 ? round1(totalMovesSum / movesCounted) : 0,
    avgMovesOnWin: winMovesCount > 0 ? round1(winMovesSum / winMovesCount) : 0,
    avgMovesOnLoss: lossMovesCount > 0 ? round1(lossMovesSum / lossMovesCount) : 0,
    shortLossesCount,
    longLossesCount,
    longestWinStreak,
    longestLossStreak,
    tiltClusters,
    vsHigherRated: finalizeColorSplit(vsHigherRated),
    vsLowerRated: finalizeColorSplit(vsLowerRated),
    primaryTimeClass,
    trendsByTimeClass,
    whiteOpenings,
    blackOpenings,
    vulnerableOpenings,
    games: trimmedGames,
  };

  const weaknesses = detectDeterministicWeaknesses(profile, allTimeStats, last30Days);
  const deterministicBrief = buildDeterministicBrief(profile, allTimeStats, last30Days, weaknesses);
  const cloningProfile = extractPlayerCloningProfile({
    profile,
    allTimeStats,
    summary: last30Days,
    statsGames: statsGamesNewestFirst,
    getPgnForGame: getCachedGamePgn,
  });
  const fairPlay = computeFairPlayScreening({
    profile,
    allTimeStats,
    summary: last30Days,
    statsGames: statsGamesNewestFirst,
    getPgnForGame: getCachedGamePgn,
  });

  return {
    fetchedAtIso: new Date(nowMs).toISOString(),
    fromCache: false,
    profile,
    allTimeStats,
    tacticsHighest,
    puzzleRushBest,
    last30Days,
    weaknesses,
    deterministicBrief,
    cloningProfile,
    fairPlay,
  };
}

/**
 * Rule-based weakness detector grounded strictly in verified 30-day games & rating gaps.
 */
export function detectDeterministicWeaknesses(
  profile: ScoutingPlayerProfile,
  allTimeStats: Partial<Record<ChessComTimeClass, TimeClassAllTimeStat>>,
  summary: Scouting30DaySummary
): WeaknessFinding[] {
  const findings: WeaknessFinding[] = [];

  if (summary.totalGames === 0) {
    findings.push({
      id: 'no-recent-games',
      severity: 'info',
      category: 'phase',
      title: 'Tidak ada data pertandingan standar pada arsip terbaru',
      metricBadge: '0 game tercatat',
      evidence: `Akun ${profile.displayUsername} belum menyelesaikan partai catur standar pada arsip terbaru yang diperiksa sehingga analisis kelemahan terkini belum bisa dihitung.`,
      counterTip: 'Gunakan data rating sepanjang masa sebagai patokan awal dan amati gaya mainnya pada 3 sampai 5 langkah pertama saat bertanding.',
    });
    return findings;
  }

  // 1. Vulnerable openings (>= 3 games & scoreRate <= 42%)
  for (const op of summary.vulnerableOpenings.slice(0, 2)) {
    const colorText = op.color === 'w' ? 'Putih' : 'Hitam';
    const isSevere = op.scoreRate <= 33 && op.games >= 4;
    findings.push({
      id: `opening-${op.key}`,
      severity: isSevere ? 'high' : 'medium',
      category: 'opening',
      title: `Rentan pada ${op.name} sebagai ${colorText}`,
      metricBadge: `${op.scoreRate}% skor (${op.games} game)`,
      evidence: `Sebagai ${colorText} di ${op.name} (${op.eco}), ia hanya mencatat ${op.wins}M-${op.draws}S-${op.losses}K (winrate ${op.winRate}%, rata-rata rating lawan ${op.avgOpponentRating}).`,
      counterTip:
        op.color === 'b'
          ? `Saat kamu memegang Putih, arahkan permainan ke jalur ${op.name} (${op.eco}) untuk menekan titik paling lemahnya.`
          : `Saat kamu memegang Hitam, siapkan balasan tajam melawan ${op.name} (${op.eco}) karena ia sering kehilangan inisiatif di struktur ini.`,
    });
  }

  // 2. Color imbalance (White vs Black >= 10% winrate gap with enough sample)
  if (summary.whiteStats.games >= 6 && summary.blackStats.games >= 6) {
    const gap = round1(summary.whiteStats.winRate - summary.blackStats.winRate);
    if (Math.abs(gap) >= 10) {
      const weakerColor = gap > 0 ? 'Hitam' : 'Putih';
      const weakerStat = gap > 0 ? summary.blackStats : summary.whiteStats;
      const strongerStat = gap > 0 ? summary.whiteStats : summary.blackStats;
      findings.push({
        id: 'color-imbalance',
        severity: Math.abs(gap) >= 18 ? 'high' : 'medium',
        category: 'color',
        title: `Performa jauh lebih lemah saat memegang ${weakerColor}`,
        metricBadge: `Selisih ${Math.abs(gap).toFixed(1)}% WR`,
        evidence: `Winrate ${weakerColor} hanya ${weakerStat.winRate}% (${weakerStat.wins}M/${weakerStat.games} game) dibandingkan ${strongerStat.winRate}% (${strongerStat.wins}M/${strongerStat.games} game) saat memegang warna sebaliknya.`,
        counterTip:
          weakerColor === 'Hitam'
            ? 'Jika kamu mendapat Putih, ambil inisiatif sejak awal dengan garis pembukaan agresif dan hindari pertukaran cepat yang mempermudah pertahanannya.'
            : 'Saat memegang Hitam, rebut inisiatif dengan pertahanan aktif daripada bermain pasif menunggu kesalahannya.',
      });
    }
  }

  // 3. Time trouble (high timeout loss ratio)
  if (summary.losses >= 5) {
    const timeoutLossPct = round1((summary.lossBreakdown.timeout / summary.losses) * 100);
    if (timeoutLossPct >= 25) {
      findings.push({
        id: 'time-trouble',
        severity: timeoutLossPct >= 38 ? 'high' : 'medium',
        category: 'time',
        title: 'Manajemen waktu bermasalah (sering kalah habis waktu)',
        metricBadge: `${timeoutLossPct}% kalah timeout`,
        evidence: `${summary.lossBreakdown.timeout} dari ${summary.losses} kekalahan 30 hari terakhir disebabkan habis waktu (bandingkan dengan ${summary.winBreakdown.timeout} kemenangan timeout).`,
        counterTip: 'Paksa posisi yang kompleks secara taktis di middlegame dan pertahankan ketegangan di papan agar ia menghabiskan waktu untuk kalkulasi.',
      });
    }
  }

  // 4. Short-game collapses (<= 20 full moves)
  if (summary.losses >= 5) {
    const shortLossPct = round1((summary.shortLossesCount / summary.losses) * 100);
    if (shortLossPct >= 28) {
      findings.push({
        id: 'early-collapse',
        severity: shortLossPct >= 40 ? 'high' : 'medium',
        category: 'phase',
        title: 'Sering tumbang cepat di fase pembukaan / awal middlegame',
        metricBadge: `${shortLossPct}% kalah <=20 langkah`,
        evidence: `${summary.shortLossesCount} dari ${summary.losses} kekalahan berakhir pada langkah ke-20 atau lebih cepat (rata-rata panjang saat kalah ${summary.avgMovesOnLoss} langkah).`,
        counterTip: 'Mainkan garis pembukaan yang tajam dan fokus pada perkembangan cepat serta ancaman taktis langsung ke raja sebelum ia sempat berkonsolidasi.',
      });
    }
  }

  // 5. Long-game / endgame fatigue (>= 40 full moves)
  if (summary.losses >= 5) {
    const longLossPct = round1((summary.longLossesCount / summary.losses) * 100);
    if (longLossPct >= 30 && summary.avgMovesOnLoss > summary.avgMovesOnWin + 3) {
      findings.push({
        id: 'endgame-fatigue',
        severity: longLossPct >= 45 ? 'high' : 'medium',
        category: 'phase',
        title: 'Penurunan akurasi pada partai panjang dan endgame',
        metricBadge: `${longLossPct}% kalah >=40 langkah`,
        evidence: `${summary.longLossesCount} dari ${summary.losses} kekalahan terjadi pada langkah ke-40 ke atas (rata-rata saat kalah ${summary.avgMovesOnLoss} langkah vs saat menang ${summary.avgMovesOnWin} langkah).`,
        counterTip: 'Jangan ragu menyederhanakan ke endgame dengan struktur pion lebih sehat; konsistensi teknik akhirnya cenderung menurun di fase panjang.',
      });
    }
  }

  // 6. Tilt / losing streaks
  if (summary.tiltClusters >= 1 || summary.longestLossStreak >= 4) {
    findings.push({
      id: 'tilt-streak',
      severity: summary.tiltClusters >= 2 || summary.longestLossStreak >= 6 ? 'high' : 'medium',
      category: 'psychology',
      title: 'Rentan mengalami rentetan kekalahan (indikasi tilt)',
      metricBadge: `Maks ${summary.longestLossStreak}x kalah beruntun`,
      evidence: `Tercatat rentetan kekalahan terpanjang ${summary.longestLossStreak} partai berturut-turut${
        summary.tiltClusters > 0
          ? ` dengan ${summary.tiltClusters} sesi kalah beruntun (3+ kalah dalam jeda < 20 menit)`
          : ''
      }.`,
      counterTip: 'Dalam format match beberapa partai, tetap tenang jika menang partai pertama karena ia cenderung bermain terlalu agresif/impulsif setelah kalah.',
    });
  }

  // 7. Checkmate vulnerability
  if (summary.losses >= 6) {
    const mateLossPct = round1((summary.lossBreakdown.checkmate / summary.losses) * 100);
    if (mateLossPct >= 42) {
      findings.push({
        id: 'king-safety',
        severity: 'medium',
        category: 'phase',
        title: 'Proporsi kekalahan langsung karena skakmat cukup tinggi',
        metricBadge: `${mateLossPct}% kalah skakmat`,
        evidence: `${summary.lossBreakdown.checkmate} dari ${summary.losses} kekalahan berakhir dengan skakmat langsung (vs ${summary.lossBreakdown.resigned} menyerah).`,
        counterTip: 'Cari peluang serangan langsung ke sayap raja, terutama pola serangan back-rank dan pengorbanan pembuka jalur raja.',
      });
    }
  }

  // 8. Large Rapid vs Blitz/Bullet rating gap
  const rapid = allTimeStats.rapid?.currentRating;
  const blitz = allTimeStats.blitz?.currentRating;
  if (rapid && blitz && rapid - blitz >= 250) {
    findings.push({
      id: 'rapid-blitz-gap',
      severity: 'info',
      category: 'rating_gap',
      title: 'Jauh lebih kuat di tempo lambat dibanding tempo cepat',
      metricBadge: `Rapid ${rapid} vs Blitz ${blitz}`,
      evidence: `Selisih rating Rapid (${rapid}) dan Blitz (${blitz}) mencapai ${rapid - blitz} poin. Ini mengindikasikan permainan mengandalkan kalkulasi sadar dibanding intuisi kilat.`,
      counterTip: 'Di tempo cepat (Blitz/Bullet), ciptakan banyak komplikasi non-teoritis agar ia kehabisan waktu berpikir; di Rapid, hindari blunder posisional sederhana.',
    });
  } else if (rapid && blitz && blitz - rapid >= 250) {
    findings.push({
      id: 'blitz-rapid-gap',
      severity: 'info',
      category: 'rating_gap',
      title: 'Cenderung pemain intuisi cepat (Blitz lebih tinggi dari Rapid)',
      metricBadge: `Blitz ${blitz} vs Rapid ${rapid}`,
      evidence: `Rating Blitz (${blitz}) unggul ${blitz - rapid} poin di atas Rapid (${rapid}).`,
      counterTip: 'Bermainlah solid dan sabar di posisi tertutup agar keunggulan intuisi taktis cepatnya berkurang.',
    });
  }

  // 9. Struggles vs higher-rated or slips vs lower-rated
  if (summary.vsLowerRated.games >= 5 && summary.vsLowerRated.winRate <= 55) {
    findings.push({
      id: 'upset-prone',
      severity: 'medium',
      category: 'matchup',
      title: 'Cukup sering terpeleset melawan lawan berating lebih rendah',
      metricBadge: `${summary.vsLowerRated.winRate}% WR vs -50 Elo`,
      evidence: `Melawan lawan minimal 50 poin di bawahnya, ia mencatat ${summary.vsLowerRated.wins}M-${summary.vsLowerRated.draws}S-${summary.vsLowerRated.losses}K (${summary.vsLowerRated.games} game).`,
      counterTip: 'Tetap solid meski ratingmu lebih rendah; ia cenderung mengambil risiko berlebih atau kurang sabar melawan lawan di bawah ratingnya.',
    });
  }

  // Sort by severity: high -> medium -> info
  const order: Record<WeaknessFinding['severity'], number> = { high: 0, medium: 1, info: 2 };
  findings.sort((a, b) => order[a.severity] - order[b.severity]);

  if (findings.length === 0) {
    findings.push({
      id: 'balanced-profile',
      severity: 'info',
      category: 'phase',
      title: 'Profil 30 hari terakhir relatif seimbang tanpa celah statistik ekstrem',
      metricBadge: `${summary.winRate}% WR (${summary.totalGames} game)`,
      evidence: `Tidak terdeteksi anomali ekstrem pada manajemen waktu, ketimpangan warna, maupun kekalahan cepat dari ${summary.totalGames} partai terakhir.`,
      counterTip: 'Fokuskan persiapan pada opening utamanya dan jalankan Scan Stockfish WASM untuk melihat fase blunder taktis yang lebih halus.',
    });
  }

  return findings;
}

function buildDeterministicBrief(
  profile: ScoutingPlayerProfile,
  allTimeStats: Partial<Record<ChessComTimeClass, TimeClassAllTimeStat>>,
  summary: Scouting30DaySummary,
  weaknesses: WeaknessFinding[]
): string {
  const statusInfo = classifyChessComAccountStatus(profile.status);
  const standingPrefix = statusInfo.isClosedOrBanned
    ? `[PERHATIAN: ${statusInfo.title} (${statusInfo.rawStatus}).] `
    : '';

  const activeModes = (['rapid', 'blitz', 'bullet', 'daily'] as ChessComTimeClass[])
    .filter((tc) => Boolean(allTimeStats[tc]))
    .map((tc) => `${TIME_CLASS_LABELS[tc]} ${allTimeStats[tc]!.currentRating}`);

  const ratingLine =
    activeModes.length > 0 ? activeModes.join(', ') : 'belum memiliki rating resmi';

  if (summary.totalGames === 0) {
    return `${standingPrefix}${profile.displayUsername} memiliki umur akun ${profile.accountAgeLabel}${
      profile.league ? ` (Liga ${profile.league})` : ''
    } dengan rating tercatat: ${ratingLine}. Belum ada partai standar pada arsip terbaru, sehingga profil kelemahan berbasis performa terkini belum tersedia.`;
  }

  const primary = summary.primaryTimeClass;
  const primaryTrend = primary ? summary.trendsByTimeClass[primary] : undefined;
  const trendText = primaryTrend
    ? `Mode paling dominan dalam sampel adalah ${TIME_CLASS_LABELS[primary!]} (${primaryTrend.gamesCount} game, tren ${
        primaryTrend.ratingDelta >= 0 ? `+${primaryTrend.ratingDelta}` : primaryTrend.ratingDelta
      } poin).`
    : '';

  const topWhite = summary.whiteOpenings[0];
  const topBlack = summary.blackOpenings[0];
  const openingText = [
    topWhite ? `Putih dominan ${topWhite.name} (${topWhite.eco}, ${topWhite.games} game)` : null,
    topBlack ? `Hitam dominan ${topBlack.name} (${topBlack.eco}, ${topBlack.games} game)` : null,
  ]
    .filter(Boolean)
    .join('; ');

  const topWeakness = weaknesses[0];
  const weaknessText = topWeakness
    ? `Celah statistik utama: ${topWeakness.title} (${topWeakness.metricBadge}).`
    : '';

  return `${standingPrefix}${profile.displayUsername} (${profile.accountAgeLabel}${
    profile.league ? `, Liga ${profile.league}` : ''
  }) mencatat ${summary.totalGames} partai standar pada sampel terbaru (${summary.wins}M-${summary.draws}S-${summary.losses}K, winrate ${summary.winRate}%). Rating aktif: ${ratingLine}. ${trendText} ${
    openingText ? `Repertoar utama: ${openingText}.` : ''
  } ${weaknessText}`.trim();
}

async function abortableSleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return;
  if (signal?.aborted) throw new Error('SCOUT_ABORTED');
  await new Promise<void>((resolve, reject) => {
    const timer = globalThis.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      globalThis.clearTimeout(timer);
      reject(new Error('SCOUT_ABORTED'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function fetchJsonWithTimeout<T>(
  url: string,
  timeoutMs = 10000,
  callerSignal?: AbortSignal,
  retryOptions?: {
    retry429DelaysMs?: number[];
    onRateLimitRetry?: (attempt: number, maxAttempts: number, delayMs: number) => void;
  }
): Promise<T> {
  if (callerSignal?.aborted) {
    throw new Error('SCOUT_ABORTED');
  }

  const delays = retryOptions?.retry429DelaysMs ?? [900];
  const maxAttempts = delays.length + 1;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const controller = new AbortController();
    const onCallerAbort = () => controller.abort();
    callerSignal?.addEventListener('abort', onCallerAbort, { once: true });
    const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      if (res.status === 403) {
        throw new Error('CHESS_COM_403');
      }
      if (res.status === 404) {
        throw new Error('CHESS_COM_404');
      }
      if (res.status === 410) {
        throw new Error('CHESS_COM_410');
      }
      if (res.status === 429) {
        if (attempt < delays.length && !callerSignal?.aborted) {
          const waitMs = delays[attempt];
          retryOptions?.onRateLimitRetry?.(attempt + 1, delays.length, waitMs);
          await abortableSleep(waitMs, callerSignal);
          continue;
        }
        throw new Error('CHESS_COM_429');
      }
      if (!res.ok) {
        throw new ScoutingHttpError(res.status, formatChessComHttpErrorMessage(res.status));
      }
      return (await res.json()) as T;
    } catch (err) {
      if (callerSignal?.aborted || (err instanceof Error && err.message === 'SCOUT_ABORTED')) {
        throw new Error('SCOUT_ABORTED');
      }
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw new Error('Permintaan ke API Chess.com melewati batas waktu (timeout). Periksa koneksi internet lalu coba lagi.');
      }
      if (err instanceof TypeError) {
        throw new Error('Tidak dapat terhubung ke API Chess.com. Periksa koneksi internet atau jaringan/CORS browser kamu.');
      }
      throw err;
    } finally {
      globalThis.clearTimeout(timer);
      callerSignal?.removeEventListener('abort', onCallerAbort);
    }
  }
  throw new Error('CHESS_COM_429');
}

interface StoredCachePayload {
  entries: Array<{ username: string; expiresAt: number; report: ScoutingReport }>;
}

function readPersistentCache(username: string): ScoutingReport | null {
  try {
    const raw = localStorage.getItem(CACHE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredCachePayload;
    const now = Date.now();
    const hit = parsed.entries?.find((e) => e.username === username && e.expiresAt > now);
    if (!hit) return null;
    return { ...hit.report, fromCache: true };
  } catch {
    return null;
  }
}

function writePersistentCache(username: string, report: ScoutingReport): void {
  try {
    const raw = localStorage.getItem(CACHE_STORAGE_KEY);
    const parsed: StoredCachePayload = raw ? (JSON.parse(raw) as StoredCachePayload) : { entries: [] };
    const now = Date.now();
    // Keep cache compact: cap stored games to 400 and retain PGN only on recent losses (other games hydrate on demand via archiveUrl)
    const CACHE_GAME_CAP = 400;
    let keptLossPgns = 0;
    const compactGames: ScoutedGame[] = report.last30Days.games.slice(0, CACHE_GAME_CAP).map((g) => {
      if (g.outcome === 'loss' && g.pgn && keptLossPgns < MAX_STORED_LOSS_PGNS) {
        keptLossPgns += 1;
        return g;
      }
      const { pgn: _omit, ...rest } = g;
      void _omit;
      return rest;
    });

    // Preserve official Chess.com accuracy sum/count for any games truncated beyond CACHE_GAME_CAP
    let truncatedChessComAccSum = report.last30Days.truncatedChessComAccSum ?? 0;
    let truncatedChessComAccCount = report.last30Days.truncatedChessComAccCount ?? 0;
    if (report.last30Days.games.length > CACHE_GAME_CAP) {
      for (const extra of report.last30Days.games.slice(CACHE_GAME_CAP)) {
        const isOfficial =
          extra.accuracySource === 'chesscom' ||
          (extra.accuracySource === undefined && extra.playerAccuracy !== null);
        if (isOfficial && extra.playerAccuracy !== null) {
          truncatedChessComAccSum += extra.playerAccuracy;
          truncatedChessComAccCount += 1;
        }
      }
    }

    const compactReport: ScoutingReport = {
      ...report,
      last30Days: {
        ...report.last30Days,
        games: compactGames,
        truncatedChessComAccSum,
        truncatedChessComAccCount,
      },
    };

    // Prefer IndexedDB when available (avoids 5 MB localStorage quota limits)
    if (typeof indexedDB !== 'undefined') {
      void idbPutScoutingEntry({
        username,
        expiresAt: now + CACHE_TTL_MS,
        report: compactReport,
      });
      return;
    }

    const filtered = (parsed.entries ?? []).filter(
      (e) => e.username !== username && e.expiresAt > now
    );
    const nextEntries = [
      { username, expiresAt: now + CACHE_TTL_MS, report: compactReport },
      ...filtered,
    ].slice(0, MAX_CACHED_PROFILES);

    // Quota-resilient write: progressively evict older cached profiles if storage is tight
    for (let cap = nextEntries.length; cap >= 1; cap--) {
      try {
        localStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify({ entries: nextEntries.slice(0, cap) }));
        return;
      } catch {
        // Retry with fewer profiles
      }
    }

    // Final minimal fallback: strip inline loss PGNs for the newest entry
    const strippedGames = compactGames.map((g) => {
      const { pgn: _omit, ...rest } = g;
      void _omit;
      return rest;
    });
    localStorage.setItem(
      CACHE_STORAGE_KEY,
      JSON.stringify({
        entries: [
          {
            username,
            expiresAt: now + CACHE_TTL_MS,
            report: { ...compactReport, last30Days: { ...compactReport.last30Days, games: strippedGames } },
          },
        ],
      })
    );
  } catch {
    // Ignore localStorage quota failures gracefully
  }
}

export function loadRecentScoutedUsernames(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_USERS_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function saveRecentScoutedUsername(displayUsername: string): string[] {
  const existing = loadRecentScoutedUsernames().filter(
    (u) => u.toLowerCase() !== displayUsername.toLowerCase()
  );
  const next = [displayUsername, ...existing].slice(0, MAX_RECENT_USERS);
  try {
    localStorage.setItem(RECENT_USERS_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }
  return next;
}

function normalizeGameKey(urlOrId: string): string {
  return urlOrId.trim().replace(/\/+$/, '').toLowerCase();
}

export function loadLocalReviewAccuracies(): Record<string, LocalGameReviewAccuracy> {
  try {
    const raw = localStorage.getItem(LOCAL_REVIEW_ACCURACY_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, LocalGameReviewAccuracy>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function persistLocalReviewAccuracies(map: Record<string, LocalGameReviewAccuracy>): void {
  try {
    const entries = Object.entries(map);
    let toWrite = map;
    if (entries.length > MAX_LOCAL_ACCURACY_ENTRIES) {
      entries.sort((a, b) => (b[1].reviewedAtIso || '').localeCompare(a[1].reviewedAtIso || ''));
      toWrite = Object.fromEntries(entries.slice(0, MAX_LOCAL_ACCURACY_ENTRIES));
    }
    localStorage.setItem(LOCAL_REVIEW_ACCURACY_KEY, JSON.stringify(toWrite));
  } catch {
    // Ignore localStorage quota failures
  }
}

export function saveLocalReviewAccuracy(
  entry: LocalGameReviewAccuracy
): Record<string, LocalGameReviewAccuracy> {
  const key = normalizeGameKey(entry.gameKey);
  const current = loadLocalReviewAccuracies();
  const next: Record<string, LocalGameReviewAccuracy> = {
    ...current,
    [key]: {
      ...entry,
      gameKey: key,
      whiteAccuracy: round1(entry.whiteAccuracy),
      blackAccuracy: round1(entry.blackAccuracy),
    },
  };
  persistLocalReviewAccuracies(next);
  return next;
}

export function pruneLocalReviewAccuracies(gameKeys: string[]): void {
  if (gameKeys.length === 0) return;
  const current = loadLocalReviewAccuracies();
  let changed = false;
  for (const rawKey of gameKeys) {
    const key = normalizeGameKey(rawKey);
    if (key in current) {
      delete current[key];
      changed = true;
    }
  }
  if (changed) {
    persistLocalReviewAccuracies(current);
  }
}

/**
 * Pure reconciler applying the exact precedence rule:
 *   Chess.com official accuracy > Local Stockfish engine accuracy > null (-)
 *
 * Returns the updated ScoutingReport (with recomputed 30-day average accuracy & source counts)
 * plus any local accuracy keys superseded by official Chess.com reviews so they can be pruned.
 */
export function reconcileReportAccuracies(
  report: ScoutingReport,
  localMap: Record<string, LocalGameReviewAccuracy>
): { report: ScoutingReport; supersededKeys: string[] } {
  const supersededKeys: string[] = [];
  let accuracySum = 0;
  let accuracyCount = 0;
  let chessComCount = 0;
  let localEngineCount = 0;

  const statsCap = report.last30Days.statsSampleCap ?? SCOUTING_STATS_GAME_CAP;

  const updatedGames: ScoutedGame[] = report.last30Days.games.map((g, idx) => {
    const inStatsSample = idx < statsCap;
    const urlKey = normalizeGameKey(g.url);
    const idKey = normalizeGameKey(g.id);
    const isOfficialChessCom =
      g.accuracySource === 'chesscom' ||
      (g.accuracySource === undefined && g.playerAccuracy !== null);

    if (isOfficialChessCom && g.playerAccuracy !== null) {
      // Official Chess.com accuracy always takes precedence over local engine estimates
      if (urlKey in localMap) supersededKeys.push(urlKey);
      if (idKey !== urlKey && idKey in localMap) supersededKeys.push(idKey);

      if (inStatsSample) {
        accuracySum += g.playerAccuracy;
        accuracyCount += 1;
        chessComCount += 1;
      }

      return {
        ...g,
        accuracySource: 'chesscom' as AccuracySource,
        accuracyEngineLabel: undefined,
      };
    }

    const localHit = localMap[urlKey] ?? localMap[idKey] ?? null;
    if (localHit) {
      const localAcc = round1(
        g.playerColor === 'w' ? localHit.whiteAccuracy : localHit.blackAccuracy
      );
      const localOppAcc = round1(
        g.playerColor === 'w' ? localHit.blackAccuracy : localHit.whiteAccuracy
      );
      if (inStatsSample) {
        accuracySum += localAcc;
        accuracyCount += 1;
        localEngineCount += 1;
      }

      return {
        ...g,
        playerAccuracy: localAcc,
        opponentAccuracy: localOppAcc,
        accuracySource: 'engine' as AccuracySource,
        accuracyEngineLabel: localHit.engineLabel,
      };
    }

    return {
      ...g,
      playerAccuracy: null,
      accuracySource: null,
      accuracyEngineLabel: undefined,
    };
  });

  const computedAvgAccuracy = accuracyCount > 0 ? round1(accuracySum / accuracyCount) : null;

  const nextSummary: Scouting30DaySummary = {
    ...report.last30Days,
    games: updatedGames,
    avgAccuracy: computedAvgAccuracy,
    accuracySampleCount: accuracyCount,
    chessComAccuracyCount: chessComCount,
    localEngineAccuracyCount: localEngineCount,
  };

  const statsSlice = updatedGames.slice(0, statsCap);
  const hasAnyPgnInMemory = statsSlice.some((g) => Boolean(getCachedGamePgn(g)));
  const accuracyChanged =
    accuracyCount !== report.last30Days.accuracySampleCount ||
    computedAvgAccuracy !== report.last30Days.avgAccuracy;

  const nextFairPlay =
    !report.fairPlay || hasAnyPgnInMemory || accuracyChanged
      ? computeFairPlayScreening({
          profile: report.profile,
          allTimeStats: report.allTimeStats,
          summary: nextSummary,
          statsGames: statsSlice,
          getPgnForGame: getCachedGamePgn,
        })
      : report.fairPlay;

  const nextReport: ScoutingReport = {
    ...report,
    last30Days: nextSummary,
    cloningProfile: report.cloningProfile
      ? {
          ...report.cloningProfile,
          avgAccuracy: computedAvgAccuracy,
        }
      : undefined,
    fairPlay: nextFairPlay,
  };

  return { report: nextReport, supersededKeys };
}

/**
 * Records a completed local Stockfish review for a scouted game and updates the active report + caches
 * ONLY if the game does not already have an official Chess.com accuracy.
 */
export function recordLocalGameReviewAccuracy(
  currentReport: ScoutingReport,
  game: ScoutedGame,
  entry: Omit<LocalGameReviewAccuracy, 'gameKey'>
): { report: ScoutingReport; updated: boolean; keptChessCom: boolean } {
  const isOfficialChessCom =
    game.accuracySource === 'chesscom' ||
    (game.accuracySource === undefined && game.playerAccuracy !== null);

  if (isOfficialChessCom) {
    return { report: currentReport, updated: false, keptChessCom: true };
  }

  const gameKey = normalizeGameKey(game.url || game.id);
  const nextLocalMap = saveLocalReviewAccuracy({ ...entry, gameKey });
  const { report: reconciled } = reconcileReportAccuracies(currentReport, nextLocalMap);

  const username = currentReport.profile.username.toLowerCase();
  const existingMem = memoryCache.get(username);
  setMemoryCacheEntry(username, reconciled, existingMem?.expiresAt);
  writePersistentCache(username, reconciled);

  return { report: reconciled, updated: true, keptChessCom: false };
}

/**
 * Upgrades a game in the active report + caches to official Chess.com accuracy when newly detected
 * (e.g. during on-demand archive PGN hydration), automatically pruning any superseded local estimate.
 */
export function applyOfficialChessComAccuracy(
  currentReport: ScoutingReport,
  game: ScoutedGame,
  whiteAccuracy: number,
  blackAccuracy: number
): ScoutingReport {
  const targetUrlKey = normalizeGameKey(game.url);
  const targetIdKey = normalizeGameKey(game.id);
  const officialAcc = round1(game.playerColor === 'w' ? whiteAccuracy : blackAccuracy);

  const patchedGames = currentReport.last30Days.games.map((g) => {
    const matches =
      normalizeGameKey(g.url) === targetUrlKey || normalizeGameKey(g.id) === targetIdKey;
    if (!matches) return g;
    return {
      ...g,
      playerAccuracy: officialAcc,
      accuracySource: 'chesscom' as AccuracySource,
      accuracyEngineLabel: undefined,
    };
  });

  const patchedReport: ScoutingReport = {
    ...currentReport,
    last30Days: {
      ...currentReport.last30Days,
      games: patchedGames,
    },
  };

  const { report: reconciled, supersededKeys } = reconcileReportAccuracies(
    patchedReport,
    loadLocalReviewAccuracies()
  );
  pruneLocalReviewAccuracies([targetUrlKey, targetIdKey, ...supersededKeys]);

  const username = currentReport.profile.username.toLowerCase();
  const existingMem = memoryCache.get(username);
  setMemoryCacheEntry(username, reconciled, existingMem?.expiresAt);
  writePersistentCache(username, reconciled);

  return reconciled;
}

/**
 * Fetches complete scouting data from Chess.com PubAPI sequentially (to respect rate limits)
 * with memory + localStorage 15-minute caching.
 */
export async function fetchChessComScoutingReport(
  rawInput: string,
  options?: {
    forceRefresh?: boolean;
    signal?: AbortSignal;
    onProgress?: (stage: string) => void;
    /** Skip writing to 5-slot localStorage cache (ideal for 50–150 account Tournament Batch Mode) */
    skipPersistentCache?: boolean;
    /** Skip pushing username into "Pencarian Terakhir" history */
    skipRecentHistory?: boolean;
    /** Polite pause between monthly archive requests during batch mode */
    interArchiveDelayMs?: number;
    /** Custom exponential backoff schedule on HTTP 429 (e.g. [2000, 5000, 10000]) */
    retry429DelaysMs?: number[];
    onRateLimitRetry?: (attempt: number, maxAttempts: number, delayMs: number) => void;
  }
): Promise<ScoutingReport> {
  const signal = options?.signal;
  const parsed = parseChessComInput(rawInput);
  if (!parsed.ok) {
    throw new Error(parsed.error);
  }
  const username = parsed.username;
  const apiBase = getChessComApiBaseUrl();
  const retryOpts = {
    retry429DelaysMs: options?.retry429DelaysMs,
    onRateLimitRetry: options?.onRateLimitRetry,
  };

  if (!options?.forceRefresh) {
    const localAccMap = loadLocalReviewAccuracies();
    const memHit = memoryCache.get(username);
    if (memHit && memHit.expiresAt > Date.now()) {
      const { report: reconciled, supersededKeys } = reconcileReportAccuracies(
        { ...memHit.report, fromCache: true },
        localAccMap
      );
      pruneLocalReviewAccuracies(supersededKeys);
      return reconciled;
    }
    const diskHit = readPersistentCache(username);
    if (diskHit) {
      const { report: reconciled, supersededKeys } = reconcileReportAccuracies(
        diskHit,
        localAccMap
      );
      pruneLocalReviewAccuracies(supersededKeys);
      setMemoryCacheEntry(username, reconciled);
      return reconciled;
    }
  }

  try {
    options?.onProgress?.(`Mengambil profil akun "${username}"...`);
    const rawPlayer = await fetchJsonWithTimeout<RawChessComPlayer>(
      `${apiBase}/player/${encodeURIComponent(username)}`,
      10000,
      signal,
      retryOpts
    );
    const accountStatus = classifyChessComAccountStatus(rawPlayer.status);

    options?.onProgress?.('Mengambil statistik rating sepanjang masa...');
    let rawStats: RawChessComStats = {};
    try {
      rawStats = await fetchJsonWithTimeout<RawChessComStats>(
        `${apiBase}/player/${encodeURIComponent(username)}/stats`,
        10000,
        signal,
        retryOpts
      );
    } catch (statsErr) {
      if (
        accountStatus.isClosedOrBanned &&
        statsErr instanceof Error &&
        (statsErr.message === 'CHESS_COM_404' || statsErr.message === 'CHESS_COM_410')
      ) {
        rawStats = {};
      } else {
        throw statsErr;
      }
    }

    options?.onProgress?.('Mengambil daftar arsip pertandingan...');
    let archivesPayload: { archives?: string[] } = { archives: [] };
    try {
      archivesPayload = await fetchJsonWithTimeout<{ archives?: string[] }>(
        `${apiBase}/player/${encodeURIComponent(username)}/games/archives`,
        10000,
        signal,
        retryOpts
      );
    } catch (archErr) {
      if (
        accountStatus.isClosedOrBanned &&
        archErr instanceof Error &&
        (archErr.message === 'CHESS_COM_404' || archErr.message === 'CHESS_COM_410')
      ) {
        archivesPayload = { archives: [] };
      } else {
        throw archErr;
      }
    }

    const allArchives = archivesPayload.archives ?? [];
    const recent30DaySet = new Set(selectRelevantArchiveUrls(allArchives));
    const candidateArchives = allArchives.slice(-MAX_ARCHIVE_FETCHES).reverse();
    const allRawGames: RawChessComGame[] = [];
    let collectedStandardGames = 0;

    // Strictly sequential archive fetches to avoid Chess.com HTTP 429 burst blocks
    for (let i = 0; i < candidateArchives.length; i++) {
      if (signal?.aborted) throw new Error('SCOUT_ABORTED');
      const archiveUrl = candidateArchives[i];
      const neededFor30Days = recent30DaySet.has(archiveUrl);
      if (!neededFor30Days && collectedStandardGames >= SCOUTING_STATS_GAME_CAP) {
        break;
      }

      if (i > 0 && options?.interArchiveDelayMs && options.interArchiveDelayMs > 0) {
        await abortableSleep(options.interArchiveDelayMs, signal);
      }

      options?.onProgress?.(
        `Mengambil arsip pertandingan terbaru (${i + 1}/${candidateArchives.length} · ${collectedStandardGames}/${SCOUTING_STATS_GAME_CAP} game)...`
      );
      try {
        const monthPayload = await fetchJsonWithTimeout<{ games?: RawChessComGame[] }>(
          rewriteChessComApiUrl(archiveUrl, apiBase),
          15000,
          signal,
          retryOpts
        );
        if (Array.isArray(monthPayload.games)) {
          for (const item of monthPayload.games) {
            allRawGames.push({ ...item, _archiveUrl: archiveUrl });
            if (
              (!item.rules || item.rules === 'chess') &&
              isSupportedTimeClass(item.time_class)
            ) {
              collectedStandardGames += 1;
            }
          }
        }
      } catch (monthErr) {
        if (
          accountStatus.isClosedOrBanned &&
          monthErr instanceof Error &&
          (monthErr.message === 'CHESS_COM_404' || monthErr.message === 'CHESS_COM_410')
        ) {
          continue;
        }
        throw monthErr;
      }
    }

    if (signal?.aborted) throw new Error('SCOUT_ABORTED');

    options?.onProgress?.('Menghitung statistik 150 game terakhir, repertoar, dan Indeks Anomali...');
    const rawReport = buildScoutingReport({
      username,
      rawPlayer,
      rawStats,
      rawGames: allRawGames,
    });
    const { report, supersededKeys } = reconcileReportAccuracies(
      rawReport,
      loadLocalReviewAccuracies()
    );
    pruneLocalReviewAccuracies(supersededKeys);

    if (!signal?.aborted) {
      setMemoryCacheEntry(username, report);
      if (!options?.skipPersistentCache) {
        writePersistentCache(username, report);
      }
      if (!options?.skipRecentHistory) {
        saveRecentScoutedUsername(report.profile.displayUsername);
      }
    }

    return report;
  } catch (err) {
    if (err instanceof ScoutingHttpError) {
      throw new ScoutingHttpError(
        err.statusCode,
        formatChessComHttpErrorMessage(err.statusCode, username)
      );
    }
    if (err instanceof Error) {
      if (err.message === 'CHESS_COM_403') {
        throw new ScoutingHttpError(403, formatChessComHttpErrorMessage(403, username));
      }
      if (err.message === 'CHESS_COM_404') {
        throw new ScoutingHttpError(404, formatChessComHttpErrorMessage(404, username));
      }
      if (err.message === 'CHESS_COM_410') {
        throw new ScoutingHttpError(410, formatChessComHttpErrorMessage(410, username));
      }
      if (err.message === 'CHESS_COM_429') {
        throw new ScoutingHttpError(429, formatChessComHttpErrorMessage(429, username));
      }
      throw err;
    }
    throw new Error('Gagal menghubungi API Chess.com. Periksa koneksi internetmu.');
  }
}

export function getCachedGamePgn(game: Pick<ScoutedGame, 'id' | 'url' | 'pgn'>): string | null {
  return game.pgn ?? pgnMemoryStore.get(game.url) ?? pgnMemoryStore.get(game.id) ?? null;
}

/**
 * Converts a single RawChessComGame from Chess.com PubAPI into a normalized ScoutedGame
 * from the perspective of `focusUsername` (or White if not matched), caching its PGN in memory.
 */
export function buildScoutedGameFromRaw(
  raw: RawChessComGame,
  focusUsername?: string | null,
  archiveUrl?: string
): { game: ScoutedGame; displayUsername: string } | null {
  if (raw.rules && raw.rules !== 'chess') return null;
  const timeClass: ChessComTimeClass = isSupportedTimeClass(raw.time_class)
    ? raw.time_class
    : 'rapid';

  const whiteName = raw.white?.username || 'Putih';
  const blackName = raw.black?.username || 'Hitam';
  const targetLower = (focusUsername ?? '').trim().toLowerCase();

  const playerColor: 'w' | 'b' =
    targetLower && blackName.toLowerCase() === targetLower ? 'b' : 'w';
  const displayUsername = playerColor === 'w' ? whiteName : blackName;

  const playerSide = playerColor === 'w' ? raw.white : raw.black;
  const oppSide = playerColor === 'w' ? raw.black : raw.white;
  const playerCode = (playerSide?.result || '').toLowerCase();
  const oppCode = (oppSide?.result || '').toLowerCase();

  let outcome: GameOutcome;
  if (playerCode === 'win') {
    outcome = 'win';
  } else if (DRAW_RESULTS.has(playerCode) || DRAW_RESULTS.has(oppCode)) {
    outcome = 'draw';
  } else if (LOSS_RESULTS.has(playerCode) || oppCode === 'win') {
    outcome = 'loss';
  } else {
    outcome = 'draw';
  }

  const term = classifyTermination(outcome, playerCode, oppCode);
  const opening = normalizeChessComOpeningName(raw.eco, raw.pgn);
  const moveCount = countFullMovesFromPgn(raw.pgn);
  const officialAcc =
    playerColor === 'w'
      ? typeof raw.accuracies?.white === 'number'
        ? round1(raw.accuracies.white)
        : null
      : typeof raw.accuracies?.black === 'number'
      ? round1(raw.accuracies.black)
      : null;

  const officialOppAcc =
    playerColor === 'w'
      ? typeof raw.accuracies?.black === 'number'
        ? round1(raw.accuracies.black)
        : null
      : typeof raw.accuracies?.white === 'number'
      ? round1(raw.accuracies.white)
      : null;

  const fallbackGameUrl = `https://www.chess.com/member/${encodeURIComponent(displayUsername.toLowerCase())}`;
  const gameUrl = safeHttpsUrl(raw.url, fallbackGameUrl);
  const id = gameUrl;

  if (raw.pgn) {
    setPgnMemory(id, raw.pgn);
    if (raw.url) setPgnMemory(raw.url, raw.pgn);
  }

  const localMap = loadLocalReviewAccuracies();
  const key = normalizeGameKey(gameUrl);
  const localHit = officialAcc === null ? localMap[key] ?? null : null;

  if (officialAcc !== null && key in localMap) {
    pruneLocalReviewAccuracies([key]);
  }

  const playerAccuracy =
    officialAcc !== null
      ? officialAcc
      : localHit
      ? round1(playerColor === 'w' ? localHit.whiteAccuracy : localHit.blackAccuracy)
      : null;
  const opponentAccuracy =
    officialOppAcc !== null
      ? officialOppAcc
      : localHit
      ? round1(playerColor === 'w' ? localHit.blackAccuracy : localHit.whiteAccuracy)
      : null;

  const accuracySource: AccuracySource | null =
    officialAcc !== null ? 'chesscom' : localHit ? 'engine' : null;

  const pgnTournamentMatch = raw.pgn?.match(/\[Tournament\s+"([^"]+)"\]/i);
  const isTournament = Boolean(
    raw.tournament ||
      pgnTournamentMatch ||
      (raw.pgn && /\[Event\s+"[^"]*(tournament|arena|swiss|championship)[^"]*"\]/i.test(raw.pgn))
  );

  return {
    displayUsername,
    game: {
      id,
      url: gameUrl,
      endTimeUnix: raw.end_time ?? Math.floor(Date.now() / 1000),
      timeClass,
      timeControl: raw.time_control || '-',
      rated: Boolean(raw.rated),
      playerColor,
      playerRating: playerSide?.rating ?? 0,
      opponentUsername: oppSide?.username || (playerColor === 'w' ? 'Hitam' : 'Putih'),
      opponentRating: oppSide?.rating ?? 0,
      outcome,
      playerResultCode: playerCode,
      opponentResultCode: oppCode,
      terminationCategory: term.category,
      terminationLabel: term.label,
      eco: opening.eco,
      openingName: opening.name,
      moveCount,
      playerAccuracy,
      opponentAccuracy,
      accuracySource,
      accuracyEngineLabel: accuracySource === 'engine' ? localHit?.engineLabel : undefined,
      isTournament,
      tournamentUrl: safeOptionalHttpsUrl(raw.tournament ?? pgnTournamentMatch?.[1]),
      archiveUrl: archiveUrl ?? raw._archiveUrl,
      pgn: raw.pgn,
    },
  };
}

/**
 * Searches in-memory and localStorage scouting caches for a game matching a numeric Chess.com game ID.
 */
export function findCachedScoutedGameById(
  gameId: string,
  gameType: 'live' | 'daily' | 'any' = 'any'
): { game: ScoutedGame; displayUsername: string } | null {
  const matches = (url: string): boolean => {
    const clean = url.trim().replace(/\/+$/, '').toLowerCase();
    if (!clean.endsWith(`/${gameId}`)) return false;
    if (gameType === 'live') return clean.includes('/live/');
    if (gameType === 'daily') return clean.includes('/daily/');
    return true;
  };

  const now = Date.now();
  for (const entry of memoryCache.values()) {
    if (entry.expiresAt <= now) continue;
    const hit = entry.report.last30Days.games.find((g) => matches(g.url) || matches(g.id));
    if (hit) {
      return { game: hit, displayUsername: entry.report.profile.displayUsername };
    }
  }

  try {
    const raw = localStorage.getItem(CACHE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredCachePayload;
    for (const entry of parsed.entries ?? []) {
      if (entry.expiresAt <= now) continue;
      const hit = entry.report?.last30Days?.games?.find(
        (g) => matches(g.url) || matches(g.id)
      );
      if (hit) {
        return { game: hit, displayUsername: entry.report.profile.displayUsername };
      }
    }
  } catch {
    // Ignore storage read errors
  }

  return null;
}

/**
 * Ensures PGN text is available for a scouted game so it can be reviewed locally with Stockfish.
 * Checks inline PGN and in-memory store first; if loaded from compact localStorage cache after
 * page reload, fetches only the single monthly archive containing the game.
 */
export async function ensureScoutedGamePgn(
  game: ScoutedGame,
  username: string,
  options?: {
    onChessComAccuracyFound?: (whiteAcc: number, blackAcc: number) => void;
  }
): Promise<string> {
  const existing = getCachedGamePgn(game);
  if (existing) return existing;

  let archiveUrl = game.archiveUrl;
  const apiBase = getChessComApiBaseUrl();
  if (!archiveUrl) {
    const dt = new Date(game.endTimeUnix * 1000);
    const yyyy = dt.getUTCFullYear();
    const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
    archiveUrl = `${apiBase}/player/${encodeURIComponent(
      username.toLowerCase()
    )}/games/${yyyy}/${mm}`;
  } else {
    archiveUrl = rewriteChessComApiUrl(archiveUrl, apiBase);
  }

  const payload = await fetchJsonWithTimeout<{ games?: RawChessComGame[] }>(archiveUrl, 15000);
  const games = payload.games ?? [];

  let matchedPgn: string | null = null;
  const targetGameKey = normalizeGameKey(game.url);
  for (const raw of games) {
    if (raw.pgn && raw.url) {
      setPgnMemory(raw.url, raw.pgn);
    }
    if (raw.url && normalizeGameKey(raw.url) === targetGameKey) {
      if (raw.pgn) {
        matchedPgn = raw.pgn;
      }
      if (
        typeof raw.accuracies?.white === 'number' &&
        typeof raw.accuracies?.black === 'number'
      ) {
        options?.onChessComAccuracyFound?.(raw.accuracies.white, raw.accuracies.black);
      }
    }
  }

  if (!matchedPgn) {
    throw new Error('PGN untuk partai ini tidak ditemukan di arsip Chess.com.');
  }

  return matchedPgn;
}

function formatDateId(unixSec: number): string {
  return new Date(unixSec * 1000).toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

/**
 * Generates a clean, self-contained Markdown scouting dossier suitable for export (.md) or copy-paste.
 */
export function buildScoutingMarkdown(
  report: ScoutingReport,
  aiAnalysis?: string | null,
  stockfishScan?: StockfishPhaseScanResult | null,
  deepFairPlayScan?: DeepFairPlayScanResult | null
): string {
  const { profile, allTimeStats, last30Days, weaknesses } = report;
  const generatedDate = new Date(report.fetchedAtIso).toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const lines: string[] = [];
  lines.push(
    `# Laporan Scouting Chess.com: ${profile.title ? `[${sanitizeMd(profile.title)}] ` : ''}${sanitizeMd(profile.displayUsername)}`
  );
  lines.push('');
  lines.push(`- **Profil:** ${safeHttpsUrl(profile.profileUrl, '')}`);
  if (profile.name) lines.push(`- **Nama:** ${sanitizeMd(profile.name)}`);
  lines.push(`- **Liga:** ${profile.league ? sanitizeMd(profile.league) : 'Tidak aktif / Tidak tersedia'}`);
  lines.push(
    `- **Umur Akun:** ${profile.accountAgeLabel} (Bergabung ${formatDateId(profile.joinedUnix)})`
  );
  const statusInfo = classifyChessComAccountStatus(profile.status);
  if (profile.countryCode) lines.push(`- **Negara:** ${profile.countryCode}`);
  if (statusInfo.isClosedOrBanned) {
    lines.push(
      `- **Status Akun:** ⚠️ **${statusInfo.title}** (\`${statusInfo.rawStatus}\`) | **Pengikut:** ${profile.followers}`
    );
    lines.push(`- **Keterangan Status:** ${statusInfo.description}`);
  } else {
    lines.push(
      `- **Status Akun:** ${statusInfo.badgeLabel} (\`${statusInfo.rawStatus}\`) | **Pengikut:** ${profile.followers}`
    );
  }
  lines.push(`- **Tanggal Scouting:** ${generatedDate} (Karsa Catur)`);
  lines.push('');

  // Section 1: All-time Ratings
  lines.push('## 1. Rating & Rekor Sepanjang Masa');
  lines.push('');
  lines.push('| Mode | Rating Saat Ini | Rating Tertinggi | Menang | Seri | Kalah | Winrate |');
  lines.push('| :--- | ---: | ---: | ---: | ---: | ---: | ---: |');
  let hasAnyRating = false;
  for (const tc of ['rapid', 'blitz', 'bullet', 'daily'] as ChessComTimeClass[]) {
    const st = allTimeStats[tc];
    if (!st) continue;
    hasAnyRating = true;
    lines.push(
      `| ${TIME_CLASS_LABELS[tc]} | **${st.currentRating}** | ${st.bestRating ?? '-'} | ${st.win} | ${st.draw} | ${st.loss} | ${st.winRate}% |`
    );
  }
  if (!hasAnyRating) {
    lines.push('| - | Belum ada rating tercatat | - | - | - | - | - |');
  }
  if (report.tacticsHighest) {
    lines.push('');
    lines.push(`- **Puzzle / Tactics Tertinggi:** ${report.tacticsHighest}`);
  }
  lines.push('');

  // Section 2: Last 150 games summary
  lines.push(`## 2. Performa ${last30Days.totalGames} Game Terakhir (Sampel Maks ${last30Days.statsSampleCap ?? 150} Game)`);
  lines.push('');
  if (last30Days.totalGames === 0) {
    lines.push('Tidak ada partai catur standar yang tercatat pada arsip terbaru.');
    lines.push('');
  } else {
    lines.push(
      `- **Total Partai Sampel Statistik:** ${last30Days.totalGames} (${last30Days.wins}M - ${last30Days.draws}S - ${last30Days.losses}K | Winrate **${last30Days.winRate}%**)`
    );
    lines.push(
      `- **Sebagai Putih:** ${last30Days.whiteStats.games} game (${last30Days.whiteStats.winRate}% winrate) | **Sebagai Hitam:** ${last30Days.blackStats.games} game (${last30Days.blackStats.winRate}% winrate)`
    );
    if (last30Days.avgAccuracy !== null) {
      lines.push(
        `- **Rata-rata Akurasi:** ${last30Days.avgAccuracy}% (dari ${last30Days.accuracySampleCount} game yang memiliki data akurasi)`
      );
    }
    if (report.cloningProfile) {
      const st = report.cloningProfile.style;
      lines.push(
        `- **Profil Gaya (VS Cloning):** ${st.archetypeLabel} (Agresivitas ${st.aggression}/100, Tukar Buah ${st.tradeTendency}/100, Ketajaman ${st.tacticalSharpness}/100, Endgame ${st.endgameStrength}/100)`
      );
    }
    lines.push(
      `- **Rata-rata Panjang Partai:** ${last30Days.avgMovesAll} langkah (Menang: ${last30Days.avgMovesOnWin}, Kalah: ${last30Days.avgMovesOnLoss})`
    );
    lines.push(
      `- **Streak:** Menang beruntun maks ${last30Days.longestWinStreak}x | Kalah beruntun maks ${last30Days.longestLossStreak}x | Sesi tilt: ${last30Days.tiltClusters}x`
    );
    lines.push(
      `- **Penyebab Kekalahan:** Skakmat ${last30Days.lossBreakdown.checkmate}, Menyerah ${last30Days.lossBreakdown.resigned}, Habis Waktu ${last30Days.lossBreakdown.timeout}, Ditinggalkan ${last30Days.lossBreakdown.abandoned}`
    );
    lines.push('');

    lines.push('### Tren Rating per Mode (Sampel Game Terbaru)');
    lines.push('');
    lines.push('| Mode | Game | Rekor (M-S-K) | Rating Awal | Rating Akhir | Perubahan | Puncak / Terendah |');
    lines.push('| :--- | ---: | :--- | ---: | ---: | ---: | :--- |');
    for (const tc of ['rapid', 'blitz', 'bullet', 'daily'] as ChessComTimeClass[]) {
      const tr = last30Days.trendsByTimeClass[tc];
      if (!tr) continue;
      const deltaStr = tr.ratingDelta >= 0 ? `+${tr.ratingDelta}` : `${tr.ratingDelta}`;
      lines.push(
        `| ${TIME_CLASS_LABELS[tc]} | ${tr.gamesCount} | ${tr.wins}-${tr.draws}-${tr.losses} (${tr.winRate}%) | ${tr.startRating} | **${tr.endRating}** | ${deltaStr} | ${tr.peakRating} / ${tr.lowRating} |`
      );
    }
    lines.push('');

    // Section 3: Favorite Openings
    lines.push(`## 3. Opening Favorit (${last30Days.totalGames} Game Terakhir)`);
    lines.push('');
    lines.push('### Sebagai Putih');
    lines.push('');
    if (last30Days.whiteOpenings.length === 0) {
      lines.push('_Tidak ada data opening Putih._');
    } else {
      lines.push('| ECO | Pembukaan | Game | M-S-K | Winrate | Skor | Rata-rata Lawan |');
      lines.push('| :--- | :--- | ---: | :--- | ---: | ---: | ---: |');
      for (const op of last30Days.whiteOpenings.slice(0, 6)) {
        lines.push(
          `| ${sanitizeMd(op.eco)} | ${sanitizeMd(op.name)} | ${op.games} | ${op.wins}-${op.draws}-${op.losses} | ${op.winRate}% | ${op.scoreRate}% | ${op.avgOpponentRating} |`
        );
      }
    }
    lines.push('');

    lines.push('### Sebagai Hitam');
    lines.push('');
    if (last30Days.blackOpenings.length === 0) {
      lines.push('_Tidak ada data opening Hitam._');
    } else {
      lines.push('| ECO | Pembukaan | Game | M-S-K | Winrate | Skor | Rata-rata Lawan |');
      lines.push('| :--- | :--- | ---: | :--- | ---: | ---: | ---: |');
      for (const op of last30Days.blackOpenings.slice(0, 6)) {
        lines.push(
          `| ${sanitizeMd(op.eco)} | ${sanitizeMd(op.name)} | ${op.games} | ${op.wins}-${op.draws}-${op.losses} | ${op.winRate}% | ${op.scoreRate}% | ${op.avgOpponentRating} |`
        );
      }
    }
    lines.push('');
  }

  // Section 4: Fair-Play Statistical Anomaly Screening
  if (report.fairPlay) {
    const fp = report.fairPlay;
    lines.push('## 4. Screening Indeks Anomali Fair Play');
    lines.push('');
    lines.push(
      `- **Indeks Anomali:** ${
        fp.anomalyIndex !== null ? `**${fp.anomalyIndex}/100**` : 'Data Belum Cukup'
      } (${fp.levelLabel}) | **Kecukupan Sampel:** ${fp.confidenceLabel}`
    );
    lines.push(`- **Ringkasan:** ${fp.headlineSummary}`);
    lines.push(
      `- **Sampel Dianalisis:** ${fp.sampleSummary.statsGamesAnalyzed} game total, ${fp.sampleSummary.longGamesAnalyzed} partai panjang (>=20 langkah), ${fp.sampleSummary.accuracyGamesAnalyzed} partai berakurasi, ${fp.sampleSummary.clockGamesAnalyzed} partai Rapid/Blitz bertimestamp \`[%clk]\`, ${fp.sampleSummary.recaptureMovesAnalyzed} posisi rekap paksa, ${fp.sampleSummary.tournamentGamesCount} partai turnamen.`
    );
    lines.push('');
    lines.push('| Sinyal | Skor | Status | Metrik | Keterangan |');
    lines.push('| :--- | ---: | :--- | :--- | :--- |');
    for (const sig of fp.signals) {
      const scoreText = sig.status === 'unavailable' ? '-' : `${sig.score}/100`;
      lines.push(
        `| ${sanitizeMd(sig.label)} | ${scoreText} | ${sig.status.toUpperCase()} | ${sanitizeMd(sig.metricText)} | ${sanitizeMd(sig.explanation)} |`
      );
    }
    if (fp.flaggedGames.length > 0) {
      lines.push('');
      lines.push('### Partai Paling Anomal untuk Ditinjau Manual');
      lines.push('');
      for (const fg of fp.flaggedGames) {
        lines.push(
          `- **${formatDateId(fg.endTimeUnix)}** vs ${sanitizeMd(fg.opponentUsername)} (${fg.opponentRating}) · ${TIME_CLASS_LABELS[fg.timeClass]} · ${fg.moveCount} langkah${
            fg.playerAccuracy !== null ? ` · Akurasi ${fg.playerAccuracy}%` : ''
          }${fg.middlegameClockCv !== null ? ` · CV waktu ${fg.middlegameClockCv}` : ''}: ${fg.reasons.join('; ')}`
        );
      }
    }
    if (deepFairPlayScan) {
      lines.push('');
      lines.push('### Deep Fair-Play Scan (Stockfish WASM)');
      lines.push('');
      lines.push(
        `- **Skor Anomali Engine:** **${deepFairPlayScan.deepAnomalyScore}/100** (${deepFairPlayScan.deepLevelLabel}) | **ACPL:** ${deepFairPlayScan.overallAcpl} | **Top-1:** ${deepFairPlayScan.overallTop1Rate}% | **Top-2:** ${deepFairPlayScan.overallTop2Rate}%`
      );
      if (deepFairPlayScan.criticalMovesTotal > 0) {
        lines.push(
          `- **Posisi Kritis Non-Rekap (Gap >= 1.5 pion):** ${deepFairPlayScan.criticalTop1Rate}% Top-1 / ${deepFairPlayScan.criticalTop2Rate}% Top-2 dari ${deepFairPlayScan.criticalMovesTotal} posisi kritis | **Lonjakan Comeback:** ${deepFairPlayScan.comebackShiftGamesCount} partai | **Jeda Panjang Sebelum Top-1 Kritis:** ${deepFairPlayScan.pauseSpikeHitsTotal}x`
        );
      }
      lines.push(`- **Ringkasan Engine:** ${deepFairPlayScan.summaryText}`);
    }
    lines.push('');
    lines.push(`> **Disclaimer:** ${fp.disclaimer}`);
    lines.push('');
  }

  // Section 5: Weaknesses
  lines.push('## 5. Temuan Kelemahan & Celah Terdeteksi');
  lines.push('');
  for (const w of weaknesses) {
    const sev = w.severity === 'high' ? 'TINGGI' : w.severity === 'medium' ? 'SEDANG' : 'INFO';
    lines.push(`### [${sev}] ${w.title} (${w.metricBadge})`);
    lines.push(`- **Bukti:** ${w.evidence}`);
    lines.push(`- **Saran Antisipasi:** ${w.counterTip}`);
    lines.push('');
  }

  // Optional Section: Stockfish WASM Phase Scan
  if (stockfishScan) {
    lines.push('## 5. Hasil Scan Blunder Stockfish WASM (Sampel Kekalahan Terbaru)');
    lines.push('');
    lines.push(
      `- **Sampel:** ${stockfishScan.gamesScanned} kekalahan terakhir (${stockfishScan.movesAnalyzed} langkah pemain dianalisis, estimasi akurasi ${stockfishScan.overallAccuracy}%)`
    );
    lines.push('');
    lines.push('| Fase | Langkah | Blunder (??) | Kesalahan (?) | Kurang Akurat (?!) | Rata-rata Loss Win% |');
    lines.push('| :--- | ---: | ---: | ---: | ---: | ---: |');
    const phaseLabels: Record<'opening' | 'middlegame' | 'endgame', string> = {
      opening: 'Opening',
      middlegame: 'Middlegame',
      endgame: 'Endgame',
    };
    for (const ph of ['opening', 'middlegame', 'endgame'] as const) {
      const p = stockfishScan.byPhase[ph];
      lines.push(
        `| ${phaseLabels[ph]} | ${p.moves} | ${p.blunders} | ${p.mistakes} | ${p.inaccuracies} | ${p.avgWinProbLoss}% |`
      );
    }
    lines.push('');
  }

  // Section: AI Analysis
  const aiSectionNum = stockfishScan ? 6 : 5;
  lines.push(`## ${aiSectionNum}. Analisis Pelatih AI`);
  lines.push('');
  if (aiAnalysis && aiAnalysis.trim()) {
    lines.push(aiAnalysis.trim());
  } else {
    lines.push(report.deterministicBrief);
  }
  lines.push('');

  // Recent Games Table
  if (last30Days.games.length > 0) {
    lines.push(`## ${aiSectionNum + 1}. Cuplikan Partai Terbaru (Maks. 15 Partai)`);
    lines.push('');
    lines.push('| Tanggal | Mode | Warna | Lawan | Hasil | Cara | Langkah | Akurasi | Pembukaan |');
    lines.push('| :--- | :--- | :--- | :--- | :--- | :--- | ---: | ---: | :--- |');
    for (const g of last30Days.games.slice(0, 15)) {
      const resLabel = g.outcome === 'win' ? 'Menang' : g.outcome === 'loss' ? 'Kalah' : 'Remis';
      const accLabel =
        g.playerAccuracy !== null
          ? g.accuracySource === 'engine'
            ? `${g.playerAccuracy}% (${g.accuracyEngineLabel ?? 'Stockfish'})`
            : `${g.playerAccuracy}%`
          : '-';
      const safeGameLink = safeOptionalHttpsUrl(g.url);
      const openingCell = safeGameLink
        ? `[${sanitizeMd(g.openingName)}](${encodeURI(safeGameLink)})`
        : sanitizeMd(g.openingName);
      lines.push(
        `| ${formatDateId(g.endTimeUnix)} | ${TIME_CLASS_LABELS[g.timeClass]} | ${
          g.playerColor === 'w' ? 'Putih' : 'Hitam'
        } | ${sanitizeMd(g.opponentUsername)} (${g.opponentRating}) | ${resLabel} | ${sanitizeMd(g.terminationLabel)} | ${
          g.moveCount || '-'
        } | ${accLabel} | ${openingCell} |`
      );
    }
    lines.push('');
  }

  return lines.join('\n');
}
