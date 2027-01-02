export type ChessComTimeClass = 'rapid' | 'blitz' | 'bullet' | 'daily';

export type GameOutcome = 'win' | 'loss' | 'draw';

export type AccuracySource = 'chesscom' | 'engine';

export type AccountStandingKind =
  | 'active'
  | 'closed'
  | 'banned_fair_play'
  | 'banned_abuse';

export interface AccountStatusInfo {
  kind: AccountStandingKind;
  rawStatus: string;
  isClosedOrBanned: boolean;
  badgeLabel: string;
  title: string;
  description: string;
  severity: 'danger' | 'warning' | 'neutral';
}

export interface LocalGameReviewAccuracy {
  gameKey: string;
  whiteAccuracy: number;
  blackAccuracy: number;
  engineLabel: string;
  preset: 'fast' | 'deep';
  reviewedAtIso: string;
}

export type TerminationCategory =
  | 'checkmate'
  | 'resigned'
  | 'timeout'
  | 'abandoned'
  | 'draw'
  | 'other';

export interface ScoutingPlayerProfile {
  username: string;
  displayUsername: string;
  name: string | null;
  title: string | null;
  avatar: string | null;
  profileUrl: string;
  countryCode: string | null;
  league: string | null;
  status: string;
  followers: number;
  joinedUnix: number;
  lastOnlineUnix: number | null;
  accountAgeLabel: string;
  accountAgeDays: number;
}

export interface TimeClassAllTimeStat {
  timeClass: ChessComTimeClass;
  currentRating: number;
  bestRating: number | null;
  bestDateUnix: number | null;
  bestGameUrl: string | null;
  rd: number | null;
  win: number;
  loss: number;
  draw: number;
  total: number;
  winRate: number;
}

export interface ScoutedGame {
  id: string;
  url: string;
  endTimeUnix: number;
  timeClass: ChessComTimeClass;
  timeControl: string;
  rated: boolean;
  playerColor: 'w' | 'b';
  playerRating: number;
  opponentUsername: string;
  opponentRating: number;
  outcome: GameOutcome;
  playerResultCode: string;
  opponentResultCode: string;
  terminationCategory: TerminationCategory;
  terminationLabel: string;
  eco: string;
  openingName: string;
  moveCount: number;
  playerAccuracy: number | null;
  /** Opponent's accuracy when available from Chess.com review or local Stockfish review */
  opponentAccuracy?: number | null;
  /** Origin of `playerAccuracy`: official Chess.com review or local Stockfish engine review */
  accuracySource?: AccuracySource | null;
  /** Short engine label when `accuracySource === 'engine'` (e.g. "SF 19 Lite", "SF 19 Full") */
  accuracyEngineLabel?: string;
  /** True when the game belongs to a Chess.com tournament / arena / swiss event */
  isTournament?: boolean;
  tournamentUrl?: string | null;
  /** Monthly archive URL used for on-demand PGN hydration when loaded from compact localStorage cache */
  archiveUrl?: string;
  /** PGN retained in memory or hydrated on demand for Stockfish review/scanning */
  pgn?: string;
}

export interface OpeningStat {
  key: string;
  eco: string;
  name: string;
  color: 'w' | 'b';
  games: number;
  wins: number;
  losses: number;
  draws: number;
  winRate: number;
  scoreRate: number;
  avgOpponentRating: number;
}

export interface RatingPoint {
  gameId: string;
  endTimeUnix: number;
  rating: number;
  outcome: GameOutcome;
  opponentUsername: string;
  opponentRating: number;
  gameUrl: string;
  openingName: string;
}

export interface TimeClass30DayTrend {
  timeClass: ChessComTimeClass;
  gamesCount: number;
  wins: number;
  losses: number;
  draws: number;
  winRate: number;
  startRating: number;
  endRating: number;
  ratingDelta: number;
  peakRating: number;
  lowRating: number;
  points: RatingPoint[];
}

export type WeaknessSeverity = 'high' | 'medium' | 'info';

export type WeaknessCategory =
  | 'opening'
  | 'color'
  | 'time'
  | 'phase'
  | 'psychology'
  | 'rating_gap'
  | 'matchup';

export interface WeaknessFinding {
  id: string;
  severity: WeaknessSeverity;
  category: WeaknessCategory;
  title: string;
  metricBadge: string;
  evidence: string;
  counterTip: string;
}

export interface ColorSplitStat {
  games: number;
  wins: number;
  losses: number;
  draws: number;
  winRate: number;
}

export interface TerminationBreakdown {
  checkmate: number;
  resigned: number;
  timeout: number;
  abandoned: number;
  other: number;
}

export interface CloningBookMove {
  uci: string;
  san: string;
  count: number;
  wins: number;
  draws: number;
  losses: number;
}

export interface CloningStyleMetrics {
  /** 0..100: attacking initiative, checks, short wins, checkmate frequency */
  aggression: number;
  /** 0..100: propensity to exchange pieces and queens early */
  tradeTendency: number;
  /** 0..100: tactical volatility, capture rate, decisive game rate */
  tacticalSharpness: number;
  /** 0..100: resilience in long games (>= 40 moves) */
  endgameStrength: number;
  /** 0..100: resistance to quick opening collapses (<= 20 moves) */
  openingReliability: number;
  castlingTendency: 'kingside' | 'queenside' | 'mixed' | 'delayed';
  archetypeLabel: string;
  traitTags: string[];
}

export interface PlayerCloningProfile {
  username: string;
  displayUsername: string;
  avatar: string | null;
  title: string | null;
  targetElo: number;
  primaryTimeClass: ChessComTimeClass | null;
  avgAccuracy: number | null;
  sampleGames: number;
  whiteSampleGames: number;
  blackSampleGames: number;
  dataConfidence: 'high' | 'medium' | 'low';
  style: CloningStyleMetrics;
  /** Compact 4-field FEN -> weighted candidate moves from player's White games */
  whiteBook: Record<string, CloningBookMove[]>;
  /** Compact 4-field FEN -> weighted candidate moves from player's Black games */
  blackBook: Record<string, CloningBookMove[]>;
  bookPositionCount: number;
  signatureWhiteOpenings: string[];
  signatureBlackOpenings: string[];
}

export interface Scouting30DaySummary {
  windowDays: number;
  /** Maximum recent standard games included in scouting statistics (150) */
  statsSampleCap?: number;
  /** Actual count of reviewable games in `games` (union of last 30 days OR last 150 games) */
  historyGamesCount?: number;
  /** True when the reviewable history spans older than 30 days to fill up to 150 games */
  historySpansBeyond30Days?: boolean;
  /** Earliest and latest timestamps in the 150-game statistics sample */
  statsDateStartUnix?: number | null;
  statsDateEndUnix?: number | null;
  totalGames: number;
  excludedVariantGames: number;
  wins: number;
  losses: number;
  draws: number;
  winRate: number;
  whiteStats: ColorSplitStat;
  blackStats: ColorSplitStat;
  avgAccuracy: number | null;
  accuracySampleCount: number;
  chessComAccuracyCount?: number;
  localEngineAccuracyCount?: number;
  /** Preserved Chess.com accuracy sum/count for games truncated beyond localStorage cache cap */
  truncatedChessComAccSum?: number;
  truncatedChessComAccCount?: number;
  lossBreakdown: TerminationBreakdown;
  winBreakdown: TerminationBreakdown;
  avgMovesAll: number;
  avgMovesOnWin: number;
  avgMovesOnLoss: number;
  shortLossesCount: number;
  longLossesCount: number;
  longestWinStreak: number;
  longestLossStreak: number;
  tiltClusters: number;
  vsHigherRated: ColorSplitStat;
  vsLowerRated: ColorSplitStat;
  primaryTimeClass: ChessComTimeClass | null;
  trendsByTimeClass: Partial<Record<ChessComTimeClass, TimeClass30DayTrend>>;
  whiteOpenings: OpeningStat[];
  blackOpenings: OpeningStat[];
  vulnerableOpenings: OpeningStat[];
  /** Sorted newest first */
  games: ScoutedGame[];
}

export interface PhaseErrorStat {
  moves: number;
  blunders: number;
  mistakes: number;
  inaccuracies: number;
  avgWinProbLoss: number;
}

export interface StockfishPhaseScanResult {
  gamesScanned: number;
  movesAnalyzed: number;
  overallAccuracy: number;
  byPhase: Record<'opening' | 'middlegame' | 'endgame', PhaseErrorStat>;
  weakestPhase: 'opening' | 'middlegame' | 'endgame' | null;
  scannedGameUrls: string[];
}

export type FairPlayRiskLevel =
  | 'official_ban'
  | 'insufficient_data'
  | 'normal'
  | 'watch'
  | 'moderate'
  | 'high';

export type FairPlayDataConfidence = 'high' | 'medium' | 'low';

export interface FairPlaySignalItem {
  id:
    | 'official_status'
    | 'clock_pacing'
    | 'recapture_delay'
    | 'accuracy_vs_elo'
    | 'tournament_shift'
    | 'rating_velocity'
    | 'upset_streaks'
    | 'account_context';
  label: string;
  /** 0..100 normalized sub-score for this dimension */
  score: number;
  /** Relative contribution weight */
  weight: number;
  status: 'normal' | 'watch' | 'elevated' | 'critical' | 'unavailable';
  metricText: string;
  explanation: string;
  alternativeNote?: string;
}

export interface FairPlayFlaggedGame {
  gameId: string;
  url: string;
  endTimeUnix: number;
  timeClass: ChessComTimeClass;
  playerColor: 'w' | 'b';
  playerRating: number;
  opponentUsername: string;
  opponentRating: number;
  outcome: GameOutcome;
  moveCount: number;
  playerAccuracy: number | null;
  opponentAccuracy?: number | null;
  isTournament?: boolean;
  middlegameClockCv: number | null;
  middlegameMedianSec: number | null;
  recaptureMedianSec?: number | null;
  anomalyPoints: number;
  reasons: string[];
}

export interface FairPlayScreeningReport {
  /** 0..100 composite anomaly index (null when insufficient_data) */
  anomalyIndex: number | null;
  level: FairPlayRiskLevel;
  levelLabel: string;
  confidence: FairPlayDataConfidence;
  confidenceLabel: string;
  isOfficiallyBannedForFairPlay: boolean;
  sampleSummary: {
    statsGamesAnalyzed: number;
    longGamesAnalyzed: number;
    accuracyGamesAnalyzed: number;
    clockGamesAnalyzed: number;
    roboticClockGamesCount: number;
    accuracyOutlierGamesCount: number;
    recaptureMovesAnalyzed: number;
    tournamentGamesCount: number;
  };
  signals: FairPlaySignalItem[];
  flaggedGames: FairPlayFlaggedGame[];
  headlineSummary: string;
  disclaimer: string;
}

export interface DeepFairPlayMovePoint {
  ply: number;
  moveNumber: number;
  san: string;
  thinkSec: number | null;
  cpLoss: number;
  winProbLoss: number;
  isCriticalPosition: boolean;
  matchedTop1: boolean;
  matchedTop2: boolean;
  wasBehindBefore: boolean;
}

export interface DeepFairPlayGameAudit {
  gameId: string;
  url: string;
  opponentUsername: string;
  opponentRating: number;
  playerRating: number;
  timeClass: ChessComTimeClass;
  moveCount: number;
  endTimeUnix: number;
  movesAnalyzed: number;
  acpl: number;
  top1Rate: number;
  top2Rate: number;
  criticalMovesCount: number;
  criticalTop1Rate: number | null;
  criticalTop2Rate: number | null;
  behindMovesCount: number;
  behindAcpl: number | null;
  normalAcpl: number | null;
  comebackShiftDetected: boolean;
  pauseBeforeCriticalTopCount: number;
  movePoints: DeepFairPlayMovePoint[];
}

export interface DeepFairPlayScanResult {
  gamesScanned: number;
  totalMovesAnalyzed: number;
  overallAcpl: number;
  overallTop1Rate: number;
  overallTop2Rate: number;
  criticalMovesTotal: number;
  criticalTop1Rate: number | null;
  criticalTop2Rate: number | null;
  comebackShiftGamesCount: number;
  pauseSpikeHitsTotal: number;
  deepAnomalyScore: number;
  deepLevel: 'normal' | 'watch' | 'moderate' | 'high';
  deepLevelLabel: string;
  summaryText: string;
  gameAudits: DeepFairPlayGameAudit[];
}

export interface ScoutingReport {
  fetchedAtIso: string;
  fromCache: boolean;
  profile: ScoutingPlayerProfile;
  allTimeStats: Partial<Record<ChessComTimeClass, TimeClassAllTimeStat>>;
  tacticsHighest: number | null;
  puzzleRushBest: number | null;
  last30Days: Scouting30DaySummary;
  weaknesses: WeaknessFinding[];
  deterministicBrief: string;
  /** Compact style & personal opening book profile powering VS Cloning */
  cloningProfile?: PlayerCloningProfile;
  /** Objective Fair-Play statistical anomaly screening (NOT a cheating verdict) */
  fairPlay?: FairPlayScreeningReport;
}
