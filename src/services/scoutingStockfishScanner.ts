import { Chess } from 'chess.js';
import { stockfishService } from './stockfishEngine';
import { detectGamePhase } from './tacticalAnalyzer';
import type { EngineScore, PieceColor } from '../types/chess';
import type {
  PhaseErrorStat,
  ScoutedGame,
  StockfishPhaseScanResult,
} from '../types/scouting';
import { computeAverageAccuracy, scoreToSideWinPct } from '../utils/chessHelpers';

export interface StockfishScanProgress {
  gameIndex: number;
  totalGames: number;
  moveIndex: number;
  totalMovesInGame: number;
  opponent: string;
}

function emptyPhaseBucket(): {
  moves: number;
  blunders: number;
  mistakes: number;
  inaccuracies: number;
  winLossSum: number;
} {
  return { moves: 0, blunders: 0, mistakes: 0, inaccuracies: 0, winLossSum: 0 };
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

/**
 * Runs a fast, bounded client-side Stockfish WebAssembly scan across up to `maxGames` recent
 * losses to quantify where the player's blunders concentrate (Opening / Middlegame / Endgame).
 * Designed to stay responsive in-browser using shallow depth + low movetime per ply.
 */
export async function scanRecentLossesWithStockfish(params: {
  games: ScoutedGame[];
  maxGames?: number;
  maxPlayerMovesPerGame?: number;
  signal?: AbortSignal;
  onProgress?: (progress: StockfishScanProgress) => void;
}): Promise<StockfishPhaseScanResult> {
  const maxGames = params.maxGames ?? 5;
  const maxPlayerMovesPerGame = params.maxPlayerMovesPerGame ?? 24;

  const candidates = params.games
    .filter((g) => g.outcome === 'loss' && Boolean(g.pgn))
    .slice(0, maxGames);

  if (candidates.length === 0) {
    throw new Error('Tidak ada kekalahan terbaru dengan PGN yang tersedia untuk di-scan Stockfish.');
  }

  const accum = {
    opening: emptyPhaseBucket(),
    middlegame: emptyPhaseBucket(),
    endgame: emptyPhaseBucket(),
  };

  const allWinLosses: number[] = [];
  const scannedGameUrls: string[] = [];
  let gamesScanned = 0;

  for (let gi = 0; gi < candidates.length; gi++) {
    if (params.signal?.aborted) {
      throw new Error('SCAN_ABORTED');
    }

    const game = candidates[gi];
    const pgn = game.pgn;
    if (!pgn) continue;

    const parser = new Chess();
    try {
      parser.loadPgn(pgn);
    } catch {
      continue;
    }

    const history = parser.history({ verbose: true });
    if (history.length < 8) continue;

    const replay = new Chess();
    const targetColor: PieceColor = game.playerColor;

    // Collect positions for the player's moves starting from ply 7 (move 4+) to skip opening move 1-3 noise
    const moveSteps: Array<{
      ply: number;
      fenBefore: string;
      fenAfter: string;
      phase: 'opening' | 'middlegame' | 'endgame';
      isPlayerMove: boolean;
    }> = [];

    for (let i = 0; i < history.length; i++) {
      const fenBefore = replay.fen();
      const mv = replay.move(history[i].san);
      if (!mv) break;
      const fenAfter = replay.fen();
      const ply = i + 1;
      const phase = detectGamePhase(replay, ply);
      moveSteps.push({
        ply,
        fenBefore,
        fenAfter,
        phase,
        isPlayerMove: mv.color === targetColor,
      });
    }

    const playerMovesToScan = moveSteps
      .filter((s) => s.isPlayerMove && s.ply >= 7)
      .slice(0, maxPlayerMovesPerGame);

    if (playerMovesToScan.length === 0) continue;

    await stockfishService.newGame();
    let prevScoreCache: { fen: string; score: EngineScore } | null = null;

    for (let mi = 0; mi < playerMovesToScan.length; mi++) {
      if (params.signal?.aborted) {
        throw new Error('SCAN_ABORTED');
      }

      const step = playerMovesToScan[mi];
      params.onProgress?.({
        gameIndex: gi + 1,
        totalGames: candidates.length,
        moveIndex: mi + 1,
        totalMovesInGame: playerMovesToScan.length,
        opponent: game.opponentUsername,
      });

      const beforeScore =
        prevScoreCache && prevScoreCache.fen === step.fenBefore
          ? prevScoreCache.score
          : (
              await stockfishService.analyzePosition(step.fenBefore, {
                depth: 8,
                multiPv: 1,
                moveTimeMs: 110,
              })
            ).score;

      if (params.signal?.aborted) {
        throw new Error('SCAN_ABORTED');
      }

      const afterAnalysis = await stockfishService.analyzePosition(step.fenAfter, {
        depth: 8,
        multiPv: 1,
        moveTimeMs: 110,
      });
      const afterScore = afterAnalysis.score;
      prevScoreCache = { fen: step.fenAfter, score: afterScore };

      const beforeWin = scoreToSideWinPct(beforeScore, targetColor);
      const afterWin = scoreToSideWinPct(afterScore, targetColor);
      const winLoss = Math.max(0, beforeWin - afterWin);

      allWinLosses.push(winLoss);
      const bucket = accum[step.phase];
      bucket.moves += 1;
      bucket.winLossSum += winLoss;

      if (winLoss > 20) {
        bucket.blunders += 1;
      } else if (winLoss > 10) {
        bucket.mistakes += 1;
      } else if (winLoss > 5) {
        bucket.inaccuracies += 1;
      }
    }

    gamesScanned += 1;
    scannedGameUrls.push(game.url);
  }

  if (gamesScanned === 0 || allWinLosses.length === 0) {
    throw new Error('Tidak cukup langkah valid pada kekalahan terbaru untuk menyelesaikan scan Stockfish.');
  }

  const finalize = (b: ReturnType<typeof emptyPhaseBucket>): PhaseErrorStat => ({
    moves: b.moves,
    blunders: b.blunders,
    mistakes: b.mistakes,
    inaccuracies: b.inaccuracies,
    avgWinProbLoss: b.moves > 0 ? round1(b.winLossSum / b.moves) : 0,
  });

  const byPhase: Record<'opening' | 'middlegame' | 'endgame', PhaseErrorStat> = {
    opening: finalize(accum.opening),
    middlegame: finalize(accum.middlegame),
    endgame: finalize(accum.endgame),
  };

  // Identify weakest phase among phases with at least 4 analyzed moves
  let weakestPhase: 'opening' | 'middlegame' | 'endgame' | null = null;
  let worstScore = -1;
  for (const ph of ['opening', 'middlegame', 'endgame'] as const) {
    const stat = byPhase[ph];
    if (stat.moves < 4) continue;
    if (stat.avgWinProbLoss > worstScore) {
      worstScore = stat.avgWinProbLoss;
      weakestPhase = ph;
    }
  }

  return {
    gamesScanned,
    movesAnalyzed: allWinLosses.length,
    overallAccuracy: computeAverageAccuracy(allWinLosses),
    byPhase,
    weakestPhase,
    scannedGameUrls,
  };
}
