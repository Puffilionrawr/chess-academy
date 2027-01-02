import { Chess } from 'chess.js';
import { isMoveInOpeningBook } from '../data/openings';
import { stockfishService } from './stockfishEngine';
import {
  buildDeterministicCoachText,
  detectMoveSacrificeAndRecapture,
  extractTacticalFacts,
} from './tacticalAnalyzer';
import type { EngineAnalysis, MoveClassification, MoveRecord, PieceColor } from '../types/chess';
import {
  classifyMove,
  computeAverageAccuracy,
  effectiveMoveAccuracyLoss,
  emptyClassificationCounts,
  scoreToSideCp,
  scoreToSideWinPct,
} from '../utils/chessHelpers';

export type ReviewDepthPreset = 'deep';

export interface ReviewPresetConfig {
  id: ReviewDepthPreset;
  label: string;
  depth: number;
  moveTimeMs: number;
  multiPv: number;
  description: string;
}

export const REVIEW_PRESETS: Record<ReviewDepthPreset, ReviewPresetConfig> = {
  deep: {
    id: 'deep',
    label: 'Mendalam (Depth 14)',
    depth: 14,
    moveTimeMs: 360,
    multiPv: 2,
    description: 'Evaluasi mendalam Stockfish (Depth 14) untuk taktik tajam, endgame, dan deteksi Brilian/Hebat.',
  },
};

export interface ParsedPgnGameStep {
  ply: number;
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
  sanHistory: string[];
  previousPieceTargetsInOpening: string[];
  isStandardStart?: boolean;
}

export interface ParsedPgnGame {
  startFen: string;
  steps: ParsedPgnGameStep[];
  provisionalMoves: MoveRecord[];
}

export interface DualPlayerReviewStats {
  whiteAccuracy: number;
  blackAccuracy: number;
  whiteCounts: Record<MoveClassification, number>;
  blackCounts: Record<MoveClassification, number>;
  whiteMoveCount: number;
  blackMoveCount: number;
  analyzedPlies: number;
}

const DEFAULT_START_FEN = new Chess().fen();

/**
 * Parses a Chess.com PGN into playable MoveRecords immediately (before Stockfish finishes)
 * so the user can inspect the board and move sheet on frame 1.
 */
export function parsePgnForReview(pgn: string): ParsedPgnGame {
  const parser = new Chess();
  parser.loadPgn(pgn);
  const headers = parser.getHeaders();
  const startFen = headers.FEN && headers.SetUp === '1' ? headers.FEN : DEFAULT_START_FEN;
  const isStandardStart = startFen.trim() === DEFAULT_START_FEN;

  const verboseMoves = parser.history({ verbose: true });
  const replay = new Chess(startFen);

  const steps: ParsedPgnGameStep[] = [];
  const provisionalMoves: MoveRecord[] = [];
  const runningSan: string[] = [];
  const whiteOpeningTargets: string[] = [];
  const blackOpeningTargets: string[] = [];

  for (let i = 0; i < verboseMoves.length; i++) {
    const fenBefore = replay.fen();
    const wasInCheckBefore = replay.isCheck();
    const legalMoveCount = replay.moves().length;
    const fenParts = fenBefore.trim().split(/\s+/);
    const parsedFullMove = fenParts.length >= 6 ? parseInt(fenParts[5], 10) : NaN;

    const vm = verboseMoves[i];
    const moved = replay.move({
      from: vm.from,
      to: vm.to,
      promotion: vm.promotion,
    });
    if (!moved) break;

    const fenAfter = replay.fen();
    const ply = i + 1;
    const moveNumber = Number.isFinite(parsedFullMove) && parsedFullMove >= 1 ? parsedFullMove : Math.ceil(ply / 2);
    const color = moved.color as PieceColor;
    const uci = `${moved.from}${moved.to}${moved.promotion ?? ''}`;
    runningSan.push(moved.san);

    const prevTargets =
      color === 'w' ? [...whiteOpeningTargets] : [...blackOpeningTargets];
    if (ply <= 16) {
      if (color === 'w') whiteOpeningTargets.push(moved.to);
      else blackOpeningTargets.push(moved.to);
    }

    const step: ParsedPgnGameStep = {
      ply,
      moveNumber,
      color,
      san: moved.san,
      uci,
      from: moved.from,
      to: moved.to,
      fenBefore,
      fenAfter,
      wasInCheckBefore,
      legalMoveCount,
      isCheckmate: replay.isCheckmate(),
      // Only terminal non-playable/dead draws stop engine evaluation; unclaimed 3-fold or 50-move mid-game must still be analyzed!
      isDrawAfter: replay.isStalemate() || replay.isInsufficientMaterial(),
      captured: moved.captured !== undefined,
      previousMoveToSquare: i > 0 ? verboseMoves[i - 1].to : null,
      sanHistory: [...runningSan],
      previousPieceTargetsInOpening: prevTargets,
      isStandardStart,
    };
    steps.push(step);

    const facts = extractTacticalFacts({
      fenBefore,
      fenAfter,
      moveSan: moved.san,
      moveUci: uci,
      movingColor: color,
      ply,
      sanHistoryIncludingCurrent: step.sanHistory,
      previousPieceMovesInOpening: prevTargets,
      evalBefore: { cp: 0, mate: null },
      evalAfter: { cp: 0, mate: null },
      bestMoveSan: null,
      isStandardStart,
    });

    provisionalMoves.push({
      ply,
      moveNumber,
      color,
      san: moved.san,
      uci,
      from: moved.from,
      to: moved.to,
      fenBefore,
      fenAfter,
      isPlayerMove: true,
      evalBefore: { cp: 0, mate: null },
      evalAfter: { cp: 0, mate: null },
      bestMoveUci: null,
      bestMoveSan: null,
      bestLineSan: [],
      continuationSan: [],
      winProbLoss: 0,
      cpLoss: 0,
      classification:
        isStandardStart && isMoveInOpeningBook(step.sanHistory, step.fenAfter) ? 'book' : 'good',
      facts,
      deterministicCoach: 'Menunggu evaluasi Stockfish untuk langkah ini...',
    });
  }

  return {
    startFen,
    steps,
    provisionalMoves,
  };
}

/**
 * Evaluates a single move record given Stockfish analysis BEFORE and AFTER the move.
 * Used for both White and Black moves during full-game review.
 */
export function buildReviewedMoveRecord(params: {
  step: ParsedPgnGameStep;
  beforeAnalysis: EngineAnalysis;
  afterAnalysis: EngineAnalysis;
}): MoveRecord {
  const { step, beforeAnalysis, afterAnalysis } = params;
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

  const isStandardStart = step.isStandardStart ?? true;
  const inBook = isStandardStart && isMoveInOpeningBook(step.sanHistory, step.fenAfter);
  const facts = extractTacticalFacts({
    fenBefore: step.fenBefore,
    fenAfter: step.fenAfter,
    moveSan: step.san,
    moveUci: step.uci,
    movingColor: step.color,
    ply: step.ply,
    sanHistoryIncludingCurrent: step.sanHistory,
    previousPieceMovesInOpening: step.previousPieceTargetsInOpening,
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

  const classification = step.isCheckmate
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
    ply: step.ply,
    moveNumber: step.moveNumber,
    color: step.color,
    san: step.san,
    uci: step.uci,
    from: step.from,
    to: step.to,
    fenBefore: step.fenBefore,
    fenAfter: step.fenAfter,
    isPlayerMove: true,
    evalBefore,
    evalAfter,
    bestMoveUci: beforeAnalysis.bestMoveUci,
    bestMoveSan: beforeAnalysis.bestMoveSan,
    bestLineSan,
    continuationSan,
    winProbLoss,
    cpLoss,
    classification,
    facts,
    deterministicCoach,
  };
}

/**
 * Computes separate accuracy and 10-tier classification counts for BOTH White and Black
 * across the currently analyzed plies.
 */
export function computeDualPlayerReviewStats(
  moves: MoveRecord[],
  analyzedCount: number
): DualPlayerReviewStats {
  const whiteCounts = emptyClassificationCounts();
  const blackCounts = emptyClassificationCounts();
  const whiteLosses: number[] = [];
  const blackLosses: number[] = [];

  const limit = Math.min(moves.length, analyzedCount);
  for (let i = 0; i < limit; i++) {
    const m = moves[i];
    const effLoss = effectiveMoveAccuracyLoss({
      winProbLoss: m.winProbLoss,
      allowedMate: m.facts.allowedMate,
      missedMate: m.facts.missedMate,
      isExactBest: m.bestMoveUci !== null && m.uci === m.bestMoveUci,
    });
    if (m.color === 'w') {
      whiteCounts[m.classification] = (whiteCounts[m.classification] ?? 0) + 1;
      whiteLosses.push(effLoss);
    } else {
      blackCounts[m.classification] = (blackCounts[m.classification] ?? 0) + 1;
      blackLosses.push(effLoss);
    }
  }

  return {
    whiteAccuracy: computeAverageAccuracy(whiteLosses),
    blackAccuracy: computeAverageAccuracy(blackLosses),
    whiteCounts,
    blackCounts,
    whiteMoveCount: whiteLosses.length,
    blackMoveCount: blackLosses.length,
    analyzedPlies: limit,
  };
}

/**
 * Progressively analyzes EVERY move of BOTH White and Black using Stockfish WASM.
 * Evaluates each unique board position only ONCE (reusing afterAnalysis as next move's
 * beforeAnalysis), halving total engine time while keeping full 10-tier move classification.
 */
export async function analyzeFullGameWithStockfish(params: {
  parsed: ParsedPgnGame;
  preset?: ReviewDepthPreset;
  signal?: AbortSignal;
  onMoveAnalyzed?: (index: number, record: MoveRecord, totalMoves: number) => void;
}): Promise<MoveRecord[]> {
  const { parsed, preset = 'deep', signal, onMoveAnalyzed } = params;
  const cfg = REVIEW_PRESETS[preset];
  const { startFen, steps } = parsed;

  if (steps.length === 0) return [];

  await stockfishService.newGame();
  if (signal?.aborted) throw new Error('REVIEW_ABORTED');

  // Evaluate initial position once
  let prevAnalysis: EngineAnalysis = await stockfishService.analyzePosition(startFen, {
    depth: cfg.depth,
    multiPv: cfg.multiPv,
    moveTimeMs: cfg.moveTimeMs,
    signal,
  });

  if (signal?.aborted) throw new Error('REVIEW_ABORTED');

  const results: MoveRecord[] = [];

  for (let i = 0; i < steps.length; i++) {
    if (signal?.aborted) throw new Error('REVIEW_ABORTED');

    const step = steps[i];
    let afterAnalysis: EngineAnalysis;

    if (step.isCheckmate) {
      afterAnalysis = {
        fen: step.fenAfter,
        depth: 0,
        bestMoveUci: null,
        bestMoveSan: null,
        score: { cp: null, mate: step.color === 'w' ? 1 : -1 },
        lines: [],
      };
    } else if (step.isDrawAfter) {
      afterAnalysis = {
        fen: step.fenAfter,
        depth: 0,
        bestMoveUci: null,
        bestMoveSan: null,
        score: { cp: 0, mate: null },
        lines: [],
      };
    } else {
      afterAnalysis = await stockfishService.analyzePosition(step.fenAfter, {
        depth: cfg.depth,
        multiPv: cfg.multiPv,
        moveTimeMs: cfg.moveTimeMs,
        signal,
      });
    }

    if (signal?.aborted) throw new Error('REVIEW_ABORTED');

    const record = buildReviewedMoveRecord({
      step,
      beforeAnalysis: prevAnalysis,
      afterAnalysis,
    });

    results.push(record);
    onMoveAnalyzed?.(i, record, steps.length);

    // Reuse this position's evaluation as beforeAnalysis for the next ply!
    prevAnalysis = afterAnalysis;
  }

  return results;
}
