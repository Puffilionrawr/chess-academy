import type {
  DifficultyPreset,
  EngineScore,
  MoveClassification,
  PieceColor,
  PieceType,
} from '../types/chess';

export const PIECE_VALUES: Record<PieceType, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

export const PIECE_NAMES_ID: Record<PieceType, string> = {
  p: 'Pion',
  n: 'Kuda',
  b: 'Gajah',
  r: 'Benteng',
  q: 'Menteri',
  k: 'Raja',
};

export const DIFFICULTY_PRESETS: DifficultyPreset[] = [
  {
    id: 'beginner',
    name: 'Pemula',
    elo: 850,
    skillLevel: 1,
    moveTimeMs: 180,
    depthLimit: 4,
    description: 'Sering melewatkan taktik sederhana. Cocok untuk membangun dasar aturan dan prinsip pembukaan.',
  },
  {
    id: 'casual',
    name: 'Kasual',
    elo: 1150,
    skillLevel: 4,
    moveTimeMs: 250,
    depthLimit: 6,
    description: 'Menghukum blunder besar, tetapi masih memberi peluang taktik 2 langkah.',
  },
  {
    id: 'club',
    name: 'Klub',
    elo: 1450,
    skillLevel: 8,
    moveTimeMs: 350,
    depthLimit: 9,
    description: 'Pengembangan solid dan taktis. Bagus untuk melatih perhitungan dan keamanan buah.',
  },
  {
    id: 'intermediate',
    name: 'Menengah',
    elo: 1750,
    skillLevel: 12,
    moveTimeMs: 450,
    depthLimit: 11,
    description: 'Permainan posisional terukur dengan akurasi taktik tajam.',
  },
  {
    id: 'advanced',
    name: 'Kuat',
    elo: 2050,
    skillLevel: 15,
    moveTimeMs: 600,
    depthLimit: 13,
    description: 'Tingkat kandidat master lokal. Menuntut rencana strategis jelas dan teknik endgame rapi.',
  },
  {
    id: 'expert',
    name: 'Ahli',
    elo: 2350,
    skillLevel: 18,
    moveTimeMs: 750,
    depthLimit: 15,
    description: 'Kekuatan master FIDE. Sangat sedikit celah taktis.',
  },
  {
    id: 'master',
    name: 'Grandmaster',
    elo: 2800,
    skillLevel: 20,
    moveTimeMs: 900,
    depthLimit: 18,
    description: 'Kekuatan penuh Stockfish WebAssembly untuk menguji batas permainanmu.',
  },
];

export interface ClassificationMeta {
  label: string;
  symbol: string;
  badgeBg: string;
  badgeText: string;
  textClass: string;
  borderClass: string;
  surfaceClass: string;
  hex: string;
}

export const CLASSIFICATION_META: Record<MoveClassification, ClassificationMeta> = {
  book: {
    label: 'Langkah Teori',
    symbol: '📖',
    badgeBg: 'bg-amber-700',
    badgeText: 'text-amber-50',
    textClass: 'text-amber-300',
    borderClass: 'border-amber-500/40',
    surfaceClass: 'bg-amber-500/10',
    hex: '#b45309',
  },
  brilliant: {
    label: 'Brilian',
    symbol: '!!',
    badgeBg: 'bg-cyan-500',
    badgeText: 'text-slate-950',
    textClass: 'text-cyan-300',
    borderClass: 'border-cyan-400/50',
    surfaceClass: 'bg-cyan-500/15',
    hex: '#06b6d4',
  },
  best: {
    label: 'Langkah Terbaik',
    symbol: '★',
    badgeBg: 'bg-emerald-500',
    badgeText: 'text-slate-950',
    textClass: 'text-emerald-300',
    borderClass: 'border-emerald-500/40',
    surfaceClass: 'bg-emerald-500/12',
    hex: '#10b981',
  },
  excellent: {
    label: 'Sangat Bagus',
    symbol: '!',
    badgeBg: 'bg-teal-500',
    badgeText: 'text-slate-950',
    textClass: 'text-teal-300',
    borderClass: 'border-teal-500/40',
    surfaceClass: 'bg-teal-500/10',
    hex: '#14b8a6',
  },
  good: {
    label: 'Bagus',
    symbol: '✓',
    badgeBg: 'bg-lime-600',
    badgeText: 'text-slate-950',
    textClass: 'text-lime-300',
    borderClass: 'border-lime-500/35',
    surfaceClass: 'bg-lime-500/10',
    hex: '#65a30d',
  },
  inaccuracy: {
    label: 'Kurang Akurat',
    symbol: '?!',
    badgeBg: 'bg-yellow-400',
    badgeText: 'text-slate-950',
    textClass: 'text-yellow-300',
    borderClass: 'border-yellow-500/40',
    surfaceClass: 'bg-yellow-500/12',
    hex: '#facc15',
  },
  mistake: {
    label: 'Kesalahan',
    symbol: '?',
    badgeBg: 'bg-orange-500',
    badgeText: 'text-slate-950',
    textClass: 'text-orange-300',
    borderClass: 'border-orange-500/45',
    surfaceClass: 'bg-orange-500/12',
    hex: '#f97316',
  },
  blunder: {
    label: 'Blunder',
    symbol: '??',
    badgeBg: 'bg-rose-600',
    badgeText: 'text-white',
    textClass: 'text-rose-400',
    borderClass: 'border-rose-500/50',
    surfaceClass: 'bg-rose-500/15',
    hex: '#e11d48',
  },
};

/**
 * Convert an EngineScore (always from White's perspective) to White's expected winning chance (0..100).
 * Uses the standard Lichess sigmoid curve calibrated against grandmaster games.
 */
export function scoreToWhiteWinPct(score: EngineScore): number {
  if (score.mate !== null) {
    if (score.mate > 0) return 100;
    if (score.mate < 0) return 0;
    return 50;
  }
  const cp = score.cp ?? 0;
  const clamped = Math.max(-2000, Math.min(2000, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1);
}

/**
 * Expected winning chance (0..100) from a specific side's perspective.
 */
export function scoreToSideWinPct(score: EngineScore, side: PieceColor): number {
  const whitePct = scoreToWhiteWinPct(score);
  return side === 'w' ? whitePct : 100 - whitePct;
}

/**
 * Numeric centipawn equivalent from a side's perspective (mate mapped to ±10000).
 */
export function scoreToSideCp(score: EngineScore, side: PieceColor): number {
  let whiteCp: number;
  if (score.mate !== null) {
    whiteCp = score.mate > 0 ? 10000 - score.mate * 10 : -10000 - score.mate * 10;
  } else {
    whiteCp = score.cp ?? 0;
  }
  return side === 'w' ? whiteCp : -whiteCp;
}

/**
 * Format an EngineScore (White's perspective) for display, e.g. "+1.4", "-0.3", "M3", "-M2".
 */
export function formatEngineScore(score: EngineScore): string {
  if (score.mate !== null) {
    if (score.mate === 0) return '#';
    return score.mate > 0 ? `M${score.mate}` : `-M${Math.abs(score.mate)}`;
  }
  const cp = score.cp ?? 0;
  const pawns = cp / 100;
  if (Math.abs(pawns) < 0.05) return '0.0';
  return `${pawns > 0 ? '+' : ''}${pawns.toFixed(1)}`;
}

/**
 * Lichess-style per-move accuracy (0..100) based on win-percentage drop.
 */
export function winLossToMoveAccuracy(winProbLoss: number): number {
  const loss = Math.max(0, winProbLoss);
  const raw = 103.1668 * Math.exp(-0.04354 * loss) - 3.1669;
  return Math.max(0, Math.min(100, raw));
}

/**
 * Compute aggregate accuracy for a list of moves by a player.
 */
export function computeAverageAccuracy(winLosses: number[]): number {
  if (winLosses.length === 0) return 100;
  const sum = winLosses.reduce((acc, loss) => acc + winLossToMoveAccuracy(loss), 0);
  return Math.round((sum / winLosses.length) * 10) / 10;
}

/**
 * Classify a move from win probability loss, centipawn loss, book status, and whether it matched engine's top move.
 */
export function classifyMove(params: {
  playedUci: string;
  bestMoveUci: string | null;
  winProbLoss: number;
  cpLoss: number;
  inBook: boolean;
  isSacrifice?: boolean;
  evalAfterSideCp: number;
}): MoveClassification {
  const { playedUci, bestMoveUci, winProbLoss, cpLoss, inBook, isSacrifice, evalAfterSideCp } = params;

  if (inBook && winProbLoss <= 4) {
    return 'book';
  }

  const isExactBest = bestMoveUci !== null && playedUci === bestMoveUci;

  if (isExactBest && isSacrifice && evalAfterSideCp >= -40) {
    return 'brilliant';
  }

  if (isExactBest || (winProbLoss <= 1.5 && cpLoss <= 15)) {
    return 'best';
  }

  if (winProbLoss <= 4.5 && cpLoss <= 45) {
    return 'excellent';
  }

  if (winProbLoss <= 9 && cpLoss <= 95) {
    return 'good';
  }

  if (winProbLoss <= 16) {
    return 'inaccuracy';
  }

  if (winProbLoss <= 27) {
    return 'mistake';
  }

  return 'blunder';
}

/**
 * Lightweight Web Audio synthesizer for crisp board move sounds without external mp3 assets.
 */
let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (Ctx) {
      audioCtx = new Ctx();
    }
  }
  return audioCtx;
}

export function playBoardSound(kind: 'move' | 'capture' | 'check' | 'castle' | 'error' | 'success'): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (kind === 'move') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(195, now);
      osc.frequency.exponentialRampToValueAtTime(95, now + 0.06);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
      osc.start(now);
      osc.stop(now + 0.075);
    } else if (kind === 'capture') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(280, now);
      osc.frequency.exponentialRampToValueAtTime(80, now + 0.09);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      osc.start(now);
      osc.stop(now + 0.11);
    } else if (kind === 'check') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(620, now);
      osc.frequency.setValueAtTime(480, now + 0.08);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.start(now);
      osc.stop(now + 0.23);
    } else if (kind === 'castle') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.setValueAtTime(290, now + 0.07);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.start(now);
      osc.stop(now + 0.17);
    } else if (kind === 'error') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(170, now);
      osc.frequency.linearRampToValueAtTime(125, now + 0.15);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.start(now);
      osc.stop(now + 0.19);
    } else if (kind === 'success') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.setValueAtTime(659.25, now + 0.09);
      osc.frequency.setValueAtTime(783.99, now + 0.18);
      gain.gain.setValueAtTime(0.13, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      osc.start(now);
      osc.stop(now + 0.35);
    }
  } catch {
    // Ignore audio context blocks
  }
}
