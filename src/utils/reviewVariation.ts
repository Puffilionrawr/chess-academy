import { Chess } from 'chess.js';
import { isMoveInOpeningBook } from '../data/openings';
import {
  buildDeterministicCoachText,
  detectMoveSacrificeAndRecapture,
  extractTacticalFacts,
} from '../services/tacticalAnalyzer';
import type {
  EngineAnalysis,
  EngineLine,
  EngineScore,
  MoveClassification,
  PieceColor,
  PieceType,
} from '../types/chess';
import { classifyMove, scoreToSideCp, scoreToSideWinPct } from './chessHelpers';

export interface MainlineMoveLike {
  ply: number;
  moveNumber: number;
  color: PieceColor;
  san: string;
  uci: string;
  from: string;
  to: string;
  fenBefore: string;
  fenAfter: string;
  evalBefore?: EngineScore;
  evalAfter?: EngineScore;
  classification?: MoveClassification;
}

export interface VariationStep {
  /** 0-based index within the variation branch */
  index: number;
  /** Fullmove number in standard chess notation (e.g. 8, 19) */
  moveNumber: number;
  color: PieceColor;
  san: string;
  uci: string;
  from: string;
  to: string;
  fenBefore: string;
  fenAfter: string;
  wasInCheckBefore: boolean;
  legalMoveCount: number;
  isCheckmate: boolean;
  isDrawAfter: boolean;
  captured: boolean;
  previousMoveToSquare: string | null;
  /** Engine evaluation status */
  analyzed: boolean;
  evalBefore: EngineScore | null;
  evalAfter: EngineScore | null;
  winProbLoss: number;
  cpLoss: number;
  classification: MoveClassification | null;
  bestMoveUci: string | null;
  bestMoveSan: string | null;
  bestLineSan: string[];
  /** Top Stockfish continuation lines AFTER this branch move (next side to move) */
  nextLines: EngineLine[];
  nextDepth: number | null;
  deterministicCoach: string;
}

export interface ActiveVariationPointer {
  /** Mainline ply where this variation forks off (0 = startFen, k = after mainline ply k) */
  anchorPly: number;
  /** 1-based cursor inside branchesByAnchor[anchorPly] (1..steps.length) */
  cursor: number;
}

export type VariationBranchMap = Record<number, VariationStep[]>;

export interface ApplyVariationMoveResult {
  ok: boolean;
  /** Non-null if the played move matched the existing mainline move instead of creating a new branch */
  matchedMainlinePly: number | null;
  branchesByAnchor: VariationBranchMap;
  activeBranch: ActiveVariationPointer | null;
  /** The newly created step that still needs Stockfish evaluation, if any */
  needsAnalysisStep: VariationStep | null;
}

function getFenFullMoveNumber(fen: string, fallback: number): number {
  const parts = fen.trim().split(/\s+/);
  const parsed = parseInt(parts[5] ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

/**
 * Applies a user or engine move on the review board, creating or extending a Chess.com-style
 * What-If variation branch without ever mutating the original mainline moves.
 */
export function applyVariationMove(params: {
  startFen: string;
  mainlineMoves: MainlineMoveLike[];
  viewPly: number;
  branchesByAnchor: VariationBranchMap;
  activeBranch: ActiveVariationPointer | null;
  from: string;
  to: string;
  promotion?: PieceType;
}): ApplyVariationMoveResult {
  const {
    startFen,
    mainlineMoves,
    viewPly,
    branchesByAnchor,
    activeBranch,
    from,
    to,
    promotion,
  } = params;

  // Case 1: Currently on the mainline (no active branch)
  if (!activeBranch) {
    const safePly = Math.max(0, Math.min(mainlineMoves.length, viewPly));
    const baseFen = safePly === 0 ? startFen : mainlineMoves[safePly - 1]?.fenAfter ?? startFen;

    let chess: Chess;
    try {
      chess = new Chess(baseFen);
    } catch {
      return {
        ok: false,
        matchedMainlinePly: null,
        branchesByAnchor,
        activeBranch,
        needsAnalysisStep: null,
      };
    }

    const wasInCheckBefore = chess.isCheck();
    const legalMoveCount = chess.moves().length;
    let moved;
    try {
      moved = chess.move({ from, to, promotion });
    } catch {
      moved = null;
    }
    if (!moved) {
      return {
        ok: false,
        matchedMainlinePly: null,
        branchesByAnchor,
        activeBranch,
        needsAnalysisStep: null,
      };
    }

    const playedUci = `${moved.from}${moved.to}${moved.promotion ?? ''}`;

    // If user played the exact next mainline move, simply advance on the mainline
    const nextMainline = mainlineMoves[safePly];
    if (nextMainline && nextMainline.uci === playedUci) {
      return {
        ok: true,
        matchedMainlinePly: safePly + 1,
        branchesByAnchor,
        activeBranch: null,
        needsAnalysisStep: null,
      };
    }

    // If an existing saved branch at this anchor already starts with this exact move, enter it
    const existingBranch = branchesByAnchor[safePly];
    if (existingBranch && existingBranch[0]?.uci === playedUci) {
      return {
        ok: true,
        matchedMainlinePly: null,
        branchesByAnchor,
        activeBranch: { anchorPly: safePly, cursor: 1 },
        needsAnalysisStep: existingBranch[0].analyzed ? null : existingBranch[0],
      };
    }

    const fenAfter = chess.fen();
    const moveNumber = getFenFullMoveNumber(baseFen, Math.floor(safePly / 2) + 1);
    const previousMoveToSquare = safePly > 0 ? mainlineMoves[safePly - 1]?.to ?? null : null;

    const newStep: VariationStep = {
      index: 0,
      moveNumber,
      color: moved.color as PieceColor,
      san: moved.san,
      uci: playedUci,
      from: moved.from,
      to: moved.to,
      fenBefore: baseFen,
      fenAfter,
      wasInCheckBefore,
      legalMoveCount,
      isCheckmate: chess.isCheckmate(),
      isDrawAfter: chess.isStalemate() || chess.isInsufficientMaterial(),
      captured: moved.captured !== undefined,
      previousMoveToSquare,
      analyzed: false,
      evalBefore: null,
      evalAfter: null,
      winProbLoss: 0,
      cpLoss: 0,
      classification: null,
      bestMoveUci: null,
      bestMoveSan: null,
      bestLineSan: [],
      nextLines: [],
      nextDepth: null,
      deterministicCoach: 'Stockfish sedang mengevaluasi langkah cabang ini dan menyiapkan lanjutan terbaik...',
    };

    return {
      ok: true,
      matchedMainlinePly: null,
      branchesByAnchor: {
        ...branchesByAnchor,
        [safePly]: [newStep],
      },
      activeBranch: { anchorPly: safePly, cursor: 1 },
      needsAnalysisStep: newStep,
    };
  }

  // Case 2: Currently inside an active variation branch
  const { anchorPly, cursor } = activeBranch;
  const existingSteps = branchesByAnchor[anchorPly] ?? [];
  const currentStep = existingSteps[cursor - 1];
  if (!currentStep) {
    return {
      ok: false,
      matchedMainlinePly: null,
      branchesByAnchor,
      activeBranch: null,
      needsAnalysisStep: null,
    };
  }

  const baseFen = currentStep.fenAfter;
  let chess: Chess;
  try {
    chess = new Chess(baseFen);
  } catch {
    return {
      ok: false,
      matchedMainlinePly: null,
      branchesByAnchor,
      activeBranch,
      needsAnalysisStep: null,
    };
  }

  const wasInCheckBefore = chess.isCheck();
  const legalMoveCount = chess.moves().length;
  let moved;
  try {
    moved = chess.move({ from, to, promotion });
  } catch {
    moved = null;
  }
  if (!moved) {
    return {
      ok: false,
      matchedMainlinePly: null,
      branchesByAnchor,
      activeBranch,
      needsAnalysisStep: null,
    };
  }

  const playedUci = `${moved.from}${moved.to}${moved.promotion ?? ''}`;

  // If next step in this branch already matches playedUci, advance cursor without discarding tail
  const nextExisting = existingSteps[cursor];
  if (nextExisting && nextExisting.uci === playedUci) {
    return {
      ok: true,
      matchedMainlinePly: null,
      branchesByAnchor,
      activeBranch: { anchorPly, cursor: cursor + 1 },
      needsAnalysisStep: nextExisting.analyzed ? null : nextExisting,
    };
  }

  const fenAfter = chess.fen();
  const moveNumber = getFenFullMoveNumber(
    baseFen,
    currentStep.color === 'b' ? currentStep.moveNumber + 1 : currentStep.moveNumber
  );

  const newStep: VariationStep = {
    index: cursor,
    moveNumber,
    color: moved.color as PieceColor,
    san: moved.san,
    uci: playedUci,
    from: moved.from,
    to: moved.to,
    fenBefore: baseFen,
    fenAfter,
    wasInCheckBefore,
    legalMoveCount,
    isCheckmate: chess.isCheckmate(),
    isDrawAfter: chess.isStalemate() || chess.isInsufficientMaterial(),
    captured: moved.captured !== undefined,
    previousMoveToSquare: currentStep.to,
    analyzed: false,
    evalBefore: null,
    evalAfter: null,
    winProbLoss: 0,
    cpLoss: 0,
    classification: null,
    bestMoveUci: null,
    bestMoveSan: null,
    bestLineSan: [],
    nextLines: [],
    nextDepth: null,
    deterministicCoach: 'Stockfish sedang mengevaluasi langkah cabang ini dan menyiapkan lanjutan terbaik...',
  };

  const nextSteps = [...existingSteps.slice(0, cursor), newStep];

  return {
    ok: true,
    matchedMainlinePly: null,
    branchesByAnchor: {
      ...branchesByAnchor,
      [anchorPly]: nextSteps,
    },
    activeBranch: { anchorPly, cursor: cursor + 1 },
    needsAnalysisStep: newStep,
  };
}

/**
 * Pure Stockfish evaluator for a single what-if variation step:
 * classifies the branch move using our calibrated 10-tier classifier and populates
 * the top 3 Stockfish continuation lines for the resulting position.
 */
export function finalizeVariationStepAnalysis(params: {
  step: VariationStep;
  beforeAnalysis: EngineAnalysis;
  afterAnalysis: EngineAnalysis;
  sanHistoryUpToStep: string[];
  isStandardStart: boolean;
}): VariationStep {
  const { step, beforeAnalysis, afterAnalysis, sanHistoryUpToStep, isStandardStart } = params;
  const evalBefore = beforeAnalysis.score;
  const evalAfter = afterAnalysis.score;

  const winBefore = scoreToSideWinPct(evalBefore, step.color);
  const winAfter = step.isCheckmate ? 100 : scoreToSideWinPct(evalAfter, step.color);
  const winProbLoss = Math.max(0, winBefore - winAfter);

  const cpBefore = scoreToSideCp(evalBefore, step.color);
  const cpAfter = step.isCheckmate ? 10000 : scoreToSideCp(evalAfter, step.color);
  const cpLoss = Math.max(0, cpBefore - cpAfter);

  const secondBestGapCp =
    beforeAnalysis.lines.length >= 2
      ? Math.max(
          0,
          scoreToSideCp(beforeAnalysis.lines[0].score, step.color) -
            scoreToSideCp(beforeAnalysis.lines[1].score, step.color)
        )
      : 0;

  const secondBestGapWinPct =
    beforeAnalysis.lines.length >= 2
      ? Math.max(
          0,
          scoreToSideWinPct(beforeAnalysis.lines[0].score, step.color) -
            scoreToSideWinPct(beforeAnalysis.lines[1].score, step.color)
        )
      : 0;

  const inBook = isStandardStart && isMoveInOpeningBook(sanHistoryUpToStep, step.fenAfter);
  const facts = extractTacticalFacts({
    fenBefore: step.fenBefore,
    fenAfter: step.fenAfter,
    moveSan: step.san,
    moveUci: step.uci,
    movingColor: step.color,
    ply: sanHistoryUpToStep.length,
    sanHistoryIncludingCurrent: sanHistoryUpToStep,
    previousPieceMovesInOpening: [],
    evalBefore,
    evalAfter,
    bestMoveSan: beforeAnalysis.bestMoveSan,
    isStandardStart,
  });

  const { isSacrifice, isObviousRecapture } = detectMoveSacrificeAndRecapture({
    fenBefore: step.fenBefore,
    toSquare: step.to,
    capturedPiece: facts.capturedPiece,
    playerHangingPiecesAfter: facts.playerHangingPiecesAfter,
    bestMoveUci: beforeAnalysis.bestMoveUci,
    afterBestMoveUci: afterAnalysis.bestMoveUci,
    previousMoveToSquare: step.previousMoveToSquare,
  });

  const classification: MoveClassification = step.isCheckmate
    ? 'best'
    : classifyMove({
        playedUci: step.uci,
        bestMoveUci: beforeAnalysis.bestMoveUci,
        winProbLoss,
        cpLoss,
        inBook,
        evalBeforeWinPct: winBefore,
        evalAfterWinPct: winAfter,
        isSacrifice,
        isObviousRecapture,
        wasInCheckBefore: step.wasInCheckBefore,
        secondBestGapWinPct,
        secondBestGapCp,
        missedMate: facts.missedMate,
        allowedMate: facts.allowedMate,
        legalMoveCount: step.legalMoveCount,
      });

  const bestLineSan =
    beforeAnalysis.lines[0]?.pvSan ??
    (beforeAnalysis.bestMoveSan ? [beforeAnalysis.bestMoveSan] : []);
  const continuationSan = afterAnalysis.lines[0]?.pvSan ?? [];

  const deterministicCoach = buildDeterministicCoachText({
    san: step.san,
    classification,
    evalBefore,
    evalAfter,
    bestMoveSan: beforeAnalysis.bestMoveSan,
    bestLineSan,
    continuationSan,
    facts,
    cpLoss,
  });

  return {
    ...step,
    analyzed: true,
    evalBefore,
    evalAfter,
    winProbLoss,
    cpLoss,
    classification,
    bestMoveUci: beforeAnalysis.bestMoveUci,
    bestMoveSan: beforeAnalysis.bestMoveSan,
    bestLineSan,
    nextLines: afterAnalysis.lines.slice(0, 3),
    nextDepth: afterAnalysis.depth,
    deterministicCoach,
  };
}

/**
 * Steps backward cleanly: walks back inside the active branch and exits back to `anchorPly`
 * once reaching the start of the branch.
 */
export function stepVariationBack(params: {
  activeBranch: ActiveVariationPointer | null;
  viewPly: number;
}): { activeBranch: ActiveVariationPointer | null; viewPly: number } {
  const { activeBranch, viewPly } = params;
  if (!activeBranch) {
    return { activeBranch: null, viewPly: Math.max(0, viewPly - 1) };
  }
  if (activeBranch.cursor > 1) {
    return {
      activeBranch: { anchorPly: activeBranch.anchorPly, cursor: activeBranch.cursor - 1 },
      viewPly: activeBranch.anchorPly,
    };
  }
  // Stepping back from cursor === 1 returns cleanly to the mainline fork point
  return { activeBranch: null, viewPly: activeBranch.anchorPly };
}

/**
 * Steps forward cleanly inside the active branch (or along mainline if no branch is active).
 */
export function stepVariationForward(params: {
  activeBranch: ActiveVariationPointer | null;
  branchesByAnchor: VariationBranchMap;
  viewPly: number;
  mainlineLength: number;
}): { activeBranch: ActiveVariationPointer | null; viewPly: number } {
  const { activeBranch, branchesByAnchor, viewPly, mainlineLength } = params;
  if (!activeBranch) {
    return { activeBranch: null, viewPly: Math.min(mainlineLength, viewPly + 1) };
  }
  const steps = branchesByAnchor[activeBranch.anchorPly] ?? [];
  if (activeBranch.cursor < steps.length) {
    return {
      activeBranch: { anchorPly: activeBranch.anchorPly, cursor: activeBranch.cursor + 1 },
      viewPly: activeBranch.anchorPly,
    };
  }
  return { activeBranch, viewPly: activeBranch.anchorPly };
}

/**
 * Formats a concise move token for inline variation pills (e.g. "8. Bf4", "8... d5", "9. O-O").
 */
export function formatVariationMoveLabel(step: VariationStep, isFirstInList: boolean): string {
  if (step.color === 'w') {
    return `${step.moveNumber}. ${step.san}`;
  }
  return isFirstInList ? `${step.moveNumber}... ${step.san}` : step.san;
}
