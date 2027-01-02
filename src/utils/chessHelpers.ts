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
  shortLabel: string;
  symbol: string;
  badgeBg: string;
  badgeText: string;
  textClass: string;
  borderClass: string;
  surfaceClass: string;
  hex: string;
}

/**
 * 10-tier move classification palette modeled on Chess.com Game Review:
 * Book, Brilliant (!!), Great (!), Best (★), Excellent (✓✓), Good (✓),
 * Inaccuracy (?!), Mistake (?), Miss (✕), Blunder (??)
 */
export const CLASSIFICATION_META: Record<MoveClassification, ClassificationMeta> = {
  book: {
    label: 'Langkah Teori',
    shortLabel: 'Teori',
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
    shortLabel: 'Brilian',
    symbol: '!!',
    badgeBg: 'bg-cyan-500',
    badgeText: 'text-slate-950',
    textClass: 'text-cyan-300',
    borderClass: 'border-cyan-400/50',
    surfaceClass: 'bg-cyan-500/15',
    hex: '#06b6d4',
  },
  great: {
    label: 'Langkah Hebat',
    shortLabel: 'Hebat',
    symbol: '!',
    badgeBg: 'bg-sky-500',
    badgeText: 'text-slate-950',
    textClass: 'text-sky-300',
    borderClass: 'border-sky-400/50',
    surfaceClass: 'bg-sky-500/15',
    hex: '#38bdf8',
  },
  best: {
    label: 'Langkah Terbaik',
    shortLabel: 'Terbaik',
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
    shortLabel: 'S. Bagus',
    symbol: '✓✓',
    badgeBg: 'bg-teal-500',
    badgeText: 'text-slate-950',
    textClass: 'text-teal-300',
    borderClass: 'border-teal-500/40',
    surfaceClass: 'bg-teal-500/10',
    hex: '#14b8a6',
  },
  good: {
    label: 'Bagus',
    shortLabel: 'Bagus',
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
    shortLabel: 'Inakurasi',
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
    shortLabel: 'Kesalahan',
    symbol: '?',
    badgeBg: 'bg-orange-500',
    badgeText: 'text-slate-950',
    textClass: 'text-orange-300',
    borderClass: 'border-orange-500/45',
    surfaceClass: 'bg-orange-500/12',
    hex: '#f97316',
  },
  miss: {
    label: 'Peluang Terlewat',
    shortLabel: 'Terlewat',
    symbol: '✕',
    badgeBg: 'bg-rose-400',
    badgeText: 'text-slate-950',
    textClass: 'text-rose-300',
    borderClass: 'border-rose-400/50',
    surfaceClass: 'bg-rose-400/15',
    hex: '#fb7185',
  },
  blunder: {
    label: 'Blunder',
    shortLabel: 'Blunder',
    symbol: '??',
    badgeBg: 'bg-rose-600',
    badgeText: 'text-white',
    textClass: 'text-rose-400',
    borderClass: 'border-rose-500/50',
    surfaceClass: 'bg-rose-500/15',
    hex: '#e11d48',
  },
};

export function emptyClassificationCounts(): Record<MoveClassification, number> {
  return {
    book: 0,
    brilliant: 0,
    great: 0,
    best: 0,
    excellent: 0,
    good: 0,
    inaccuracy: 0,
    mistake: 0,
    miss: 0,
    blunder: 0,
  };
}

/**
 * Convert an EngineScore (always from White's perspective) to White's Expected Points (0..100).
 * Uses the standard calibrated chess win-probability sigmoid curve.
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
 * Expected Points (0..100) from a specific side's perspective.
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
 * CAPS2 / Lichess-style per-move accuracy (0..100) based on Expected Points loss.
 */
export function winLossToMoveAccuracy(winProbLoss: number): number {
  const loss = Math.max(0, winProbLoss);
  const raw = 103.1668 * Math.exp(-0.04354 * loss) - 3.1669;
  return Math.max(0, Math.min(100, raw));
}

/**
 * Effective Expected-Points loss used for aggregate accuracy scoring.
 * Prevents catastrophic blunders (such as walking into forced mate from an already
 * losing position where raw EP drop is tiny) from receiving artificially inflated accuracy.
 */
export function effectiveMoveAccuracyLoss(params: {
  winProbLoss: number;
  allowedMate?: boolean;
  missedMate?: boolean;
  isExactBest?: boolean;
}): number {
  const base = Math.max(0, params.winProbLoss);
  if (params.allowedMate && !params.isExactBest) {
    return Math.max(base, 55);
  }
  if (params.missedMate && !params.isExactBest) {
    return Math.max(base, 25);
  }
  return base;
}

/**
 * Compute aggregate accuracy for a list of moves by a player.
 * Uses a 50/50 blend of arithmetic mean and harmonic mean (similar to Lichess / CAPS2)
 * so catastrophic blunders meaningfully impact the overall accuracy score instead of
 * being washed out by routine moves.
 */
export function computeAverageAccuracy(winLosses: number[]): number {
  if (winLosses.length === 0) return 100;
  const moveAccs = winLosses.map(winLossToMoveAccuracy);
  const arith = moveAccs.reduce((acc, a) => acc + a, 0) / moveAccs.length;
  const harmonic =
    moveAccs.length / moveAccs.reduce((acc, a) => acc + 1 / Math.max(4, a), 0);
  const blended = Math.max(0, Math.min(100, (arith + harmonic) / 2));
  return Math.round(blended * 10) / 10;
}

export interface ClassifyMoveInput {
  playedUci: string;
  bestMoveUci: string | null;
  /** Expected Points drop for moving side (0..100) */
  winProbLoss: number;
  /** Centipawn drop for moving side */
  cpLoss: number;
  inBook: boolean;
  /** Player's expected points (0..100) BEFORE move */
  evalBeforeWinPct: number;
  /** Player's expected points (0..100) AFTER move */
  evalAfterWinPct: number;
  /** True non-recapture piece sacrifice (active or passive) */
  isSacrifice?: boolean;
  /** Obvious direct recapture on the square the opponent just moved to (excluded from Great Move) */
  isObviousRecapture?: boolean;
  /** Was the moving side already in check before this move (forced escape is not Brilliant) */
  wasInCheckBefore?: boolean;
  /** Expected Points gap between PV #1 and PV #2 (0..100) */
  secondBestGapWinPct?: number;
  /** Centipawn gap between PV #1 and PV #2 */
  secondBestGapCp?: number;
  /** Did the player miss a forced mate? */
  missedMate?: boolean;
  /** Did the player allow a forced mate for opponent? */
  allowedMate?: boolean;
  /** Number of legal moves available in the position (1 legal move is forced, never Great/Brilliant) */
  legalMoveCount?: number;
}

/**
 * Chess.com Expected Points inspired 10-tier move classifier:
 * - Book: standard opening book line with minimal loss
 * - Brilliant (!!): genuine piece sacrifice that is best/near-best, not already crushing, keeps >= ~equal, meaningful edge
 * - Great (!): critical only-move (PV#1 far ahead of PV#2) that saves or wins a decisive position
 * - Best (★): engine top move or <= 0.5% EP loss
 * - Excellent (✓✓): <= 2.0% EP loss
 * - Good (✓): <= 5.0% EP loss
 * - Inaccuracy (?!): <= 10.0% EP loss
 * - Miss (✕): missed a big winning chance / forced mate (EP loss >= 14% from winning position), yet position remains playable (>= 42% EP)
 * - Mistake (?): <= 20.0% EP loss
 * - Blunder (??): > 20.0% EP loss or allowed forced mate
 */
export function classifyMove(input: ClassifyMoveInput): MoveClassification {
  const {
    playedUci,
    bestMoveUci,
    winProbLoss,
    inBook,
    evalBeforeWinPct,
    evalAfterWinPct,
    isSacrifice = false,
    isObviousRecapture = false,
    wasInCheckBefore = false,
    secondBestGapWinPct = 0,
    secondBestGapCp = 0,
    missedMate = false,
    allowedMate = false,
    legalMoveCount = 20,
  } = input;

  // Established ECO opening theory (allows sharp gambits/sidelines up to 6.5% EP loss,
  // while still flagging genuine opening blunders like 2...f6?? Damiano or 5...Nxd5?? Fried Liver)
  if (inBook && winProbLoss <= 6.5) {
    return 'book';
  }

  const isExactBest = bestMoveUci !== null && playedUci === bestMoveUci;

  // Forced single legal move -> simply Best, never Great or Brilliant
  if (legalMoveCount <= 1) {
    return 'best';
  }

  // Brilliant (!!): genuine active or passive sacrifice, not escaping check, not already completely trivial (> 95% EP / +8 or forced mate),
  // keeps at least rough equality (>= 45% EP), and stands clearly ahead or maintains winning initiative
  if (
    (isExactBest || winProbLoss <= 2.0) &&
    isSacrifice &&
    !wasInCheckBefore &&
    evalBeforeWinPct < 95 &&
    evalAfterWinPct >= 45 &&
    (secondBestGapWinPct >= 6 || secondBestGapCp >= 90 || evalAfterWinPct >= 62)
  ) {
    return 'brilliant';
  }

  // Great Move (!): critical non-recapture only-move where PV #2 drops sharply (>= 14% EP or >= 180 cp worse)
  // in a non-trivial position (not already completely winning > 92% or completely lost < 35%)
  if (
    (isExactBest || winProbLoss <= 1.0) &&
    !isObviousRecapture &&
    evalBeforeWinPct < 92 &&
    evalAfterWinPct >= 35 &&
    (secondBestGapWinPct >= 14 || secondBestGapCp >= 180)
  ) {
    return 'great';
  }

  if (isExactBest) {
    return 'best';
  }

  if (allowedMate) {
    return 'blunder';
  }

  if (winProbLoss <= 0.5) {
    return 'best';
  }

  if (winProbLoss <= 2.0) {
    return 'excellent';
  }

  if (winProbLoss <= 5.0) {
    return 'good';
  }

  // Miss (✕): had a clear winning chance (or forced mate) and threw away >= 14% EP,
  // yet the resulting position is still equal or better (>= 42% EP) rather than losing
  if ((missedMate || (evalBeforeWinPct >= 64 && winProbLoss >= 14.0)) && evalAfterWinPct >= 42) {
    return 'miss';
  }

  if (winProbLoss <= 10.0) {
    return 'inaccuracy';
  }

  if (winProbLoss <= 20.0) {
    return 'mistake';
  }

  return 'blunder';
}
