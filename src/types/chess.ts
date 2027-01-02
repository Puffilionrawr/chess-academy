export type PieceColor = 'w' | 'b';
export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';

export type MoveClassification =
  | 'book'
  | 'brilliant'
  | 'great'
  | 'best'
  | 'excellent'
  | 'good'
  | 'inaccuracy'
  | 'mistake'
  | 'miss'
  | 'blunder';

export interface EngineScore {
  /** Centipawns from White's perspective (+ means White is better) */
  cp: number | null;
  /** Mate in N moves from White's perspective (+ means White mates, - means Black mates) */
  mate: number | null;
}

export interface EngineLine {
  multipv: number;
  depth: number;
  score: EngineScore;
  /** UCI move sequence e.g. ['e2e4', 'e7e5', 'g1f3'] */
  pvUci: string[];
  /** SAN move sequence converted for human reading */
  pvSan: string[];
}

export interface EngineAnalysis {
  fen: string;
  depth: number;
  bestMoveUci: string | null;
  bestMoveSan: string | null;
  score: EngineScore;
  lines: EngineLine[];
}

export interface HangingPieceInfo {
  square: string;
  piece: PieceType;
  color: PieceColor;
  value: number;
}

export interface TacticalFacts {
  gamePhase: 'opening' | 'middlegame' | 'endgame';
  openingName: string | null;
  openingEco: string | null;
  isCapture: boolean;
  capturedPiece: PieceType | null;
  isCheck: boolean;
  isCheckmate: boolean;
  isCastling: boolean;
  isPromotion: boolean;
  playerHangingPiecesAfter: HangingPieceInfo[];
  opponentHangingPiecesAfter: HangingPieceInfo[];
  missedTacticCapture: boolean;
  missedMate: boolean;
  allowedMate: boolean;
  materialDiffWhiteBefore: number;
  materialDiffWhiteAfter: number;
  centerControlDelta: number;
  developedMinorPiece: boolean;
  movedSamePieceTwiceInOpening: boolean;
}

export interface MoveRecord {
  ply: number;
  moveNumber: number;
  color: PieceColor;
  san: string;
  uci: string;
  from: string;
  to: string;
  fenBefore: string;
  fenAfter: string;
  isPlayerMove: boolean;
  /** Evaluation BEFORE this move (White's perspective) */
  evalBefore: EngineScore;
  /** Evaluation AFTER this move (White's perspective) */
  evalAfter: EngineScore;
  /** Best move engine recommended BEFORE this move */
  bestMoveUci: string | null;
  bestMoveSan: string | null;
  /** Principal variation if player played the best move */
  bestLineSan: string[];
  /** Best refutation / continuation AFTER player's move */
  continuationSan: string[];
  /** Win probability drop for the moving side (0 to 100) */
  winProbLoss: number;
  /** Centipawn loss for the moving side */
  cpLoss: number;
  classification: MoveClassification;
  facts: TacticalFacts;
  /** Fast deterministic explanation grounded in Stockfish + board facts */
  deterministicCoach: string;
  /** Enriched Gemini AI explanation (populated asynchronously when API key is configured) */
  aiCoach?: string;
  aiLoading?: boolean;
  aiError?: string;
  /** True while Stockfish is still evaluating this freshly played move (excluded from accuracy until finalized) */
  provisional?: boolean;
}

export interface BoardArrow {
  from: string;
  to: string;
  color: 'green' | 'red' | 'amber' | 'blue';
  opacity?: number;
}

export interface BoardSquareHighlight {
  square: string;
  color: 'green' | 'red' | 'amber' | 'blue';
}

export interface DifficultyPreset {
  id: string;
  name: string;
  elo: number;
  skillLevel: number;
  moveTimeMs: number;
  depthLimit: number;
  description: string;
}

export type CoachMode = 'realtime' | 'exam';

export type GeminiModelId = 'gemini-helium' | 'gemini-3.5-flash-lite' | 'gemini-4-neon';

export type EngineVariant = 'sf19-full' | 'sf19-nnue' | 'sf10-fast';

export type TimeControlId =
  | 'none'
  | 'bullet_1_0'
  | 'blitz_3_2'
  | 'blitz_5_0'
  | 'rapid_10_0'
  | 'rapid_15_10';

export interface TimeControlPreset {
  id: TimeControlId;
  label: string;
  shortLabel: string;
  category: 'unlimited' | 'bullet' | 'blitz' | 'rapid';
  initialMs: number;
  incrementMs: number;
}

export interface PremoveAction {
  from: string;
  to: string;
}

export interface TokenUsageDelta {
  inputTokens: number;
  outputTokens: number;
  thoughtTokens: number;
  totalTokens: number;
}

export interface ModelUsageBucket {
  requests: number;
  inputTokens: number;
  outputTokens: number;
  thoughtTokens: number;
  totalTokens: number;
}

export interface GeminiUsageStats {
  totalRequests: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalThoughtTokens: number;
  totalTokens: number;
  todayDate: string;
  todayRequests: number;
  todayTokens: number;
  byModel: Record<GeminiModelId, ModelUsageBucket>;
  lastUpdatedIso: string | null;
}

export interface AppSettings {
  geminiApiKey: string;
  geminiModel: GeminiModelId;
  autoAskGeminiOnMove: boolean;
  coachMode: CoachMode;
  showEvalBar: boolean;
  showBestMoveArrow: boolean;
  boardTheme: 'emerald' | 'walnut' | 'slate';
  engineVariant: EngineVariant;
  /** Optional custom Chess.com PubAPI proxy base URL (e.g. https://proxy.domain.com/pub) */
  chessComApiProxyUrl?: string;
  /** Web Audio chess sound effects toggle */
  soundEnabled?: boolean;
  /** Master SFX volume (0..1) */
  soundVolume?: number;
  /** Whether the first-visit onboarding card/modal has been dismissed */
  onboardingDismissed?: boolean;
  /** Default selected time control in Play mode */
  timeControlId?: TimeControlId;
}

export interface SavedGameSummary {
  id: string;
  dateIso: string;
  /** Optional custom starting FEN when the game started from Custom Board / Explorer FEN */
  startFen?: string;
  /** Optional time control label (e.g. "Blitz 3+2") */
  timeControlLabel?: string;
  playerColor: PieceColor;
  difficultyName: string;
  difficultyElo: number;
  result: 'win' | 'loss' | 'draw' | 'unfinished';
  resultReason: string;
  openingName: string;
  playerAccuracy: number;
  totalMoves: number;
  counts: Record<MoveClassification, number>;
  moves: MoveRecord[];
}

export type LessonCategory = 'opening' | 'tactics' | 'strategy' | 'endgame';
export type LessonLevel = 'Dasar' | 'Menengah' | 'Lanjutan' | 'Mahir';

export interface DemoStep {
  uci: string;
  san: string;
  explanation: string;
  arrows?: BoardArrow[];
}

export interface InteractiveDrill {
  id: string;
  title: string;
  prompt: string;
  fen: string;
  playerColor: PieceColor;
  /**
   * Alternating sequence of moves starting with player's move:
   * [playerMove1Uci, opponentReply1Uci, playerMove2Uci, ...]
   * Length is always odd (1, 3, 5...).
   */
  solutionUci: string[];
  /** Optional alternate winning first moves (UCI) accepted as valid */
  acceptedFirstMovesUci?: string[];
  hint: string;
  successExplanation: string;
  arrowsOnHint?: BoardArrow[];
}

export interface AcademyLesson {
  id: string;
  category: LessonCategory;
  level: LessonLevel;
  order: number;
  title: string;
  subtitle: string;
  estimatedMinutes: number;
  summary: string;
  keyPrinciples: string[];
  commonMistakes: string[];
  demoStartFen: string;
  demoOrientation: PieceColor;
  demoSteps: DemoStep[];
  drills: InteractiveDrill[];
}

export interface CoachChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  fenAtQuestion: string;
  timestamp: number;
  source: 'gemini' | 'deterministic';
}
