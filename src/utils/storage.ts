import type {
  AppSettings,
  GeminiModelId,
  GeminiUsageStats,
  ModelUsageBucket,
  SavedGameSummary,
  TokenUsageDelta,
} from '../types/chess';

const SETTINGS_KEY = 'karsa_catur_settings_v1';
const GAMES_KEY = 'karsa_catur_games_v1';
const ACADEMY_PROGRESS_KEY = 'karsa_catur_academy_v1';
const GEMINI_USAGE_KEY = 'karsa_catur_gemini_usage_v1';

export const USAGE_UPDATED_EVENT = 'karsa-gemini-usage-updated';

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
};

export interface AcademyProgress {
  completedLessonIds: string[];
  solvedDrillIds: string[];
}

export const DEFAULT_ACADEMY_PROGRESS: AcademyProgress = {
  completedLessonIds: [],
  solvedDrillIds: [],
};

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
        'gemini-3.5-flash-lite': { ...emptyBucket(), ...(parsed.byModel?.['gemini-3.5-flash-lite'] ?? {}) },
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
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadSavedGames(): SavedGameSummary[] {
  try {
    const raw = localStorage.getItem(GAMES_KEY);
    if (!raw) return [];
    return JSON.parse(raw) as SavedGameSummary[];
  } catch {
    return [];
  }
}

export function saveGameSummary(game: SavedGameSummary): SavedGameSummary[] {
  const existing = loadSavedGames().filter((g) => g.id !== game.id);
  const fullList = [game, ...existing].slice(0, 30);
  // Progressively trim older games on QuotaExceededError so the newest game is never silently dropped
  const caps = [30, 20, 12, 6, 3, 1];
  for (const cap of caps) {
    const candidate = fullList.slice(0, cap);
    try {
      localStorage.setItem(GAMES_KEY, JSON.stringify(candidate));
      return candidate;
    } catch {
      // Retry with smaller cap
    }
  }
  return fullList;
}

export function deleteSavedGame(id: string): SavedGameSummary[] {
  const next = loadSavedGames().filter((g) => g.id !== id);
  try {
    localStorage.setItem(GAMES_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }
  return next;
}

export function loadAcademyProgress(): AcademyProgress {
  try {
    const raw = localStorage.getItem(ACADEMY_PROGRESS_KEY);
    if (!raw) return DEFAULT_ACADEMY_PROGRESS;
    const parsed = JSON.parse(raw) as Partial<AcademyProgress>;
    return {
      completedLessonIds: parsed.completedLessonIds ?? [],
      solvedDrillIds: parsed.solvedDrillIds ?? [],
    };
  } catch {
    return DEFAULT_ACADEMY_PROGRESS;
  }
}

export function saveAcademyProgress(progress: AcademyProgress): void {
  try {
    localStorage.setItem(ACADEMY_PROGRESS_KEY, JSON.stringify(progress));
  } catch {
    // Ignore
  }
}
