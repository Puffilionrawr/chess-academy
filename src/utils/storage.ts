import type {
  AppSettings,
  GeminiModelId,
  GeminiUsageStats,
  ModelUsageBucket,
  SavedGameSummary,
  TokenUsageDelta,
} from '../types/chess';
import {
  idbDeleteGame,
  idbGetAllGames,
  idbPutGames,
} from './indexedDbStorage';

const SETTINGS_KEY = 'karsa_catur_settings_v1';
const GAMES_KEY = 'karsa_catur_games_v1';
const GAMES_IDB_MIGRATED_KEY = 'karsa_catur_games_idb_migrated_v1';
const ACADEMY_PROGRESS_KEY = 'karsa_catur_academy_v1';
const GEMINI_USAGE_KEY = 'karsa_catur_gemini_usage_v1';

export const USAGE_UPDATED_EVENT = 'karsa-gemini-usage-updated';
export const MAX_SAVED_GAMES_IDB = 200;

export const DEFAULT_SETTINGS: AppSettings = {
  geminiApiKey: '',
  geminiModel: 'gemini-helium',
  autoAskGeminiOnMove: true,
  coachMode: 'realtime',
  showEvalBar: true,
  showBestMoveArrow: true,
  boardTheme: 'emerald',
  engineVariant: 'sf19-nnue',
  chessComApiProxyUrl: '',
  soundEnabled: true,
  soundVolume: 0.7,
  onboardingDismissed: false,
  timeControlId: 'none',
};

export interface AcademyProgress {
  completedLessonIds: string[];
  solvedDrillIds: string[];
}

export const DEFAULT_ACADEMY_PROGRESS: AcademyProgress = {
  completedLessonIds: [],
  solvedDrillIds: [],
};

/** Synchronous in-memory mirror of IndexedDB saved games for instant reads */
let gamesMemoryCache: SavedGameSummary[] | null = null;

function readLegacyLocalGames(): SavedGameSummary[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(GAMES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedGameSummary[]) : [];
  } catch {
    return [];
  }
}

function writeCompactLocalGamesFallback(games: SavedGameSummary[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    // Keep only compact newest entries in localStorage as fallback if IndexedDB is unavailable
    const caps = [10, 5, 2, 1];
    for (const cap of caps) {
      try {
        localStorage.setItem(GAMES_KEY, JSON.stringify(games.slice(0, cap)));
        return;
      } catch {
        // retry smaller
      }
    }
  } catch {
    // ignore
  }
}

/**
 * Hydrates saved games from IndexedDB and automatically migrates legacy localStorage games once
 * so large PGN/analysis histories never hit the 5 MB localStorage ceiling.
 */
export async function hydrateSavedGamesFromIndexedDb(): Promise<SavedGameSummary[]> {
  const legacy = readLegacyLocalGames();
  const idbGames = await idbGetAllGames();

  // Merge by unique id (newest first) so no legacy or IDB game is ever lost
  const mergedMap = new Map<string, SavedGameSummary>();
  for (const g of idbGames) {
    if (g && typeof g.id === 'string') mergedMap.set(g.id, g);
  }
  for (const g of legacy) {
    if (g && typeof g.id === 'string' && !mergedMap.has(g.id)) {
      mergedMap.set(g.id, g);
    }
  }

  const merged = Array.from(mergedMap.values())
    .sort((a, b) => (b.dateIso || '').localeCompare(a.dateIso || ''))
    .slice(0, MAX_SAVED_GAMES_IDB);

  gamesMemoryCache = merged;

  const alreadyMigrated =
    typeof localStorage !== 'undefined' && localStorage.getItem(GAMES_IDB_MIGRATED_KEY) === '1';

  if (merged.length > 0 && (legacy.length > 0 || !alreadyMigrated)) {
    await idbPutGames(merged);
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(GAMES_IDB_MIGRATED_KEY, '1');
        // Free up 5 MB localStorage quota once safely migrated into IndexedDB
        localStorage.removeItem(GAMES_KEY);
      } catch {
        // ignore
      }
    }
  }

  return merged;
}

function todayDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function emptyBucket(): ModelUsageBucket {
  return { requests: 0, inputTokens: 0, outputTokens: 0, thoughtTokens: 0, totalTokens: 0 };
}

export function createEmptyUsageStats(): GeminiUsageStats {
  return {
    totalRequests: 0,
    totalInputTokens: 0,
    totalOutputTokens: 0,
    totalThoughtTokens: 0,
    totalTokens: 0,
    todayDate: todayDateKey(),
    todayRequests: 0,
    todayTokens: 0,
    byModel: {
      'gemini-helium': emptyBucket(),
      'gemini-3.5-flash-lite': emptyBucket(),
      'gemini-4-neon': emptyBucket(),
    },
    lastUpdatedIso: null,
  };
}

export function loadGeminiUsage(): GeminiUsageStats {
  try {
    if (typeof localStorage === 'undefined') return createEmptyUsageStats();
    const raw = localStorage.getItem(GEMINI_USAGE_KEY);
    if (!raw) return createEmptyUsageStats();
    const parsed = JSON.parse(raw) as Partial<GeminiUsageStats>;
    const base = createEmptyUsageStats();
    const today = todayDateKey();
    const sameDay = parsed.todayDate === today;

    return {
      ...base,
      ...parsed,
      todayDate: today,
      todayRequests: sameDay ? parsed.todayRequests ?? 0 : 0,
      todayTokens: sameDay ? parsed.todayTokens ?? 0 : 0,
      byModel: {
        'gemini-helium': { ...emptyBucket(), ...(parsed.byModel?.['gemini-helium'] ?? {}) },
        'gemini-3.5-flash-lite': {
          ...emptyBucket(),
          ...(parsed.byModel?.['gemini-3.5-flash-lite'] ?? {}),
        },
        'gemini-4-neon': { ...emptyBucket(), ...(parsed.byModel?.['gemini-4-neon'] ?? {}) },
      },
    };
  } catch {
    return createEmptyUsageStats();
  }
}

export function recordGeminiUsage(model: GeminiModelId, delta: TokenUsageDelta): GeminiUsageStats {
  const current = loadGeminiUsage();
  const bucket = current.byModel[model] ?? emptyBucket();

  const nextBucket: ModelUsageBucket = {
    requests: bucket.requests + 1,
    inputTokens: bucket.inputTokens + delta.inputTokens,
    outputTokens: bucket.outputTokens + delta.outputTokens,
    thoughtTokens: bucket.thoughtTokens + delta.thoughtTokens,
    totalTokens: bucket.totalTokens + delta.totalTokens,
  };

  const next: GeminiUsageStats = {
    ...current,
    totalRequests: current.totalRequests + 1,
    totalInputTokens: current.totalInputTokens + delta.inputTokens,
    totalOutputTokens: current.totalOutputTokens + delta.outputTokens,
    totalThoughtTokens: current.totalThoughtTokens + delta.thoughtTokens,
    totalTokens: current.totalTokens + delta.totalTokens,
    todayDate: todayDateKey(),
    todayRequests: current.todayRequests + 1,
    todayTokens: current.todayTokens + delta.totalTokens,
    byModel: {
      ...current.byModel,
      [model]: nextBucket,
    },
    lastUpdatedIso: new Date().toISOString(),
  };

  try {
    localStorage.setItem(GEMINI_USAGE_KEY, JSON.stringify(next));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(USAGE_UPDATED_EVENT, { detail: next }));
    }
  } catch {
    // Ignore storage quota errors
  }

  return next;
}

export function resetGeminiUsage(): GeminiUsageStats {
  const empty = createEmptyUsageStats();
  try {
    localStorage.setItem(GEMINI_USAGE_KEY, JSON.stringify(empty));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(USAGE_UPDATED_EVENT, { detail: empty }));
    }
  } catch {
    // Ignore
  }
  return empty;
}

export function loadSettings(): AppSettings {
  try {
    if (typeof localStorage === 'undefined') return DEFAULT_SETTINGS;
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadSavedGames(): SavedGameSummary[] {
  if (gamesMemoryCache !== null) return gamesMemoryCache;
  const legacy = readLegacyLocalGames();
  gamesMemoryCache = legacy;
  return legacy;
}

export function saveGameSummary(game: SavedGameSummary): SavedGameSummary[] {
  const existing = loadSavedGames().filter((g) => g.id !== game.id);
  const fullList = [game, ...existing].slice(0, MAX_SAVED_GAMES_IDB);
  gamesMemoryCache = fullList;

  if (typeof indexedDB !== 'undefined') {
    void idbPutGames(fullList);
  } else {
    writeCompactLocalGamesFallback(fullList);
  }
  return fullList;
}

export function deleteSavedGame(id: string): SavedGameSummary[] {
  const next = loadSavedGames().filter((g) => g.id !== id);
  gamesMemoryCache = next;

  if (typeof indexedDB !== 'undefined') {
    void idbDeleteGame(id);
  } else {
    writeCompactLocalGamesFallback(next);
  }
  return next;
}

export function loadAcademyProgress(): AcademyProgress {
  try {
    if (typeof localStorage === 'undefined') return DEFAULT_ACADEMY_PROGRESS;
    const raw = localStorage.getItem(ACADEMY_PROGRESS_KEY);
    if (!raw) return DEFAULT_ACADEMY_PROGRESS;
    const parsed = JSON.parse(raw) as Partial<AcademyProgress>;
    return {
      completedLessonIds: Array.isArray(parsed.completedLessonIds) ? parsed.completedLessonIds : [],
      solvedDrillIds: Array.isArray(parsed.solvedDrillIds) ? parsed.solvedDrillIds : [],
    };
  } catch {
    return DEFAULT_ACADEMY_PROGRESS;
  }
}

export function saveAcademyProgress(progress: AcademyProgress): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(ACADEMY_PROGRESS_KEY, JSON.stringify(progress));
  } catch {
    // Ignore
  }
}

export interface KarsaBackupPayload {
  app: 'karsa-catur';
  schemaVersion: 1;
  exportedAtIso: string;
  academyProgress: AcademyProgress;
  savedGames: SavedGameSummary[];
  /** Non-secret preferences only (API key is intentionally excluded for safety) */
  preferences: Omit<AppSettings, 'geminiApiKey'>;
}

export function buildKarsaBackupPayload(
  settings: AppSettings = loadSettings(),
  academyProgress: AcademyProgress = loadAcademyProgress(),
  savedGames: SavedGameSummary[] = loadSavedGames()
): KarsaBackupPayload {
  const { geminiApiKey: _omitSecret, ...safePrefs } = settings;
  void _omitSecret;
  return {
    app: 'karsa-catur',
    schemaVersion: 1,
    exportedAtIso: new Date().toISOString(),
    academyProgress,
    savedGames,
    preferences: safePrefs,
  };
}

export function parseAndValidateKarsaBackup(
  rawJson: string
):
  | { ok: true; payload: KarsaBackupPayload }
  | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'File bukan JSON yang valid.' };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: 'Struktur file backup tidak valid.' };
  }

  const obj = parsed as Partial<KarsaBackupPayload>;
  if (obj.app !== 'karsa-catur' || obj.schemaVersion !== 1) {
    return {
      ok: false,
      error: 'File ini bukan backup resmi Karsa Catur (schema v1).',
    };
  }

  const completedLessonIds = Array.isArray(obj.academyProgress?.completedLessonIds)
    ? obj.academyProgress.completedLessonIds.filter((x): x is string => typeof x === 'string')
    : [];
  const solvedDrillIds = Array.isArray(obj.academyProgress?.solvedDrillIds)
    ? obj.academyProgress.solvedDrillIds.filter((x): x is string => typeof x === 'string')
    : [];

  const savedGames = Array.isArray(obj.savedGames)
    ? obj.savedGames
        .filter(
          (g): g is SavedGameSummary =>
            Boolean(g) &&
            typeof g === 'object' &&
            typeof g.id === 'string' &&
            typeof g.dateIso === 'string' &&
            Array.isArray(g.moves)
        )
        .slice(0, MAX_SAVED_GAMES_IDB)
    : [];

  const rawPrefs = (obj.preferences && typeof obj.preferences === 'object' ? obj.preferences : {}) as Partial<AppSettings>;
  const { geminiApiKey: _ignoreKey, ...cleanPrefs } = rawPrefs;
  void _ignoreKey;

  return {
    ok: true,
    payload: {
      app: 'karsa-catur',
      schemaVersion: 1,
      exportedAtIso: typeof obj.exportedAtIso === 'string' ? obj.exportedAtIso : new Date().toISOString(),
      academyProgress: {
        completedLessonIds: Array.from(new Set(completedLessonIds)),
        solvedDrillIds: Array.from(new Set(solvedDrillIds)),
      },
      savedGames,
      preferences: {
        ...DEFAULT_SETTINGS,
        ...cleanPrefs,
      },
    },
  };
}

export async function restoreKarsaBackup(
  payload: KarsaBackupPayload,
  currentSettings: AppSettings
): Promise<{
  settings: AppSettings;
  academyProgress: AcademyProgress;
  savedGames: SavedGameSummary[];
}> {
  const nextSettings: AppSettings = {
    ...DEFAULT_SETTINGS,
    ...payload.preferences,
    // Always preserve current user's local Gemini API Key
    geminiApiKey: currentSettings.geminiApiKey,
  };
  saveSettings(nextSettings);

  const curProg = loadAcademyProgress();
  const mergedProgress: AcademyProgress = {
    completedLessonIds: Array.from(
      new Set([...curProg.completedLessonIds, ...payload.academyProgress.completedLessonIds])
    ),
    solvedDrillIds: Array.from(
      new Set([...curProg.solvedDrillIds, ...payload.academyProgress.solvedDrillIds])
    ),
  };
  saveAcademyProgress(mergedProgress);

  const existingGames = loadSavedGames();
  const mergedMap = new Map<string, SavedGameSummary>();
  for (const g of payload.savedGames) mergedMap.set(g.id, g);
  for (const g of existingGames) {
    if (!mergedMap.has(g.id)) mergedMap.set(g.id, g);
  }
  const mergedGames = Array.from(mergedMap.values())
    .sort((a, b) => (b.dateIso || '').localeCompare(a.dateIso || ''))
    .slice(0, MAX_SAVED_GAMES_IDB);

  gamesMemoryCache = mergedGames;
  if (typeof indexedDB !== 'undefined') {
    await idbPutGames(mergedGames);
  } else {
    writeCompactLocalGamesFallback(mergedGames);
  }

  return {
    settings: nextSettings,
    academyProgress: mergedProgress,
    savedGames: mergedGames,
  };
}
