import type { AppSettings, SavedGameSummary } from '../types/chess';

const SETTINGS_KEY = 'karsa_catur_settings_v1';
const GAMES_KEY = 'karsa_catur_games_v1';
const ACADEMY_PROGRESS_KEY = 'karsa_catur_academy_v1';

export const DEFAULT_SETTINGS: AppSettings = {
  geminiApiKey: '',
  geminiModel: 'gemini-helium',
  autoAskGeminiOnMove: true,
  coachMode: 'realtime',
  showEvalBar: true,
  showBestMoveArrow: true,
  soundEnabled: true,
  boardTheme: 'emerald',
};

export interface AcademyProgress {
  completedLessonIds: string[];
  solvedDrillIds: string[];
}

export const DEFAULT_ACADEMY_PROGRESS: AcademyProgress = {
  completedLessonIds: [],
  solvedDrillIds: [],
};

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
  const next = [game, ...existing].slice(0, 30);
  try {
    localStorage.setItem(GAMES_KEY, JSON.stringify(next));
  } catch {
    // Ignore quota errors
  }
  return next;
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
