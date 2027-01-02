import { Chess } from 'chess.js';
import { stockfishService } from './stockfishEngine';
import { detectGamePhase } from './tacticalAnalyzer';
import type { PieceColor } from '../types/chess';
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
 * Selects up to `limit` player moves spanning the FULL game (including late middlegame & endgame)
 * so long losses never have their deciding endgame moves truncated.
 */
function selectStratifiedMoves<T>(moves: T[], limit: number): T[] {
  if (moves.length <= limit) return moves;

  // Always retain the final 6 losing moves so deciding endgame/tactical errors are captured
  const tailCount = Math.min(6, Math.floor(limit / 3));
  const headBudget = limit - tailCount;
  const headPool = moves.slice(0, moves.length - tailCount);
  const picked: T[] = [];

  for (let i = 0; i < headBudget; i++) {
    const idx = Math.floor((i * headPool.length) / headBudget);
    picked.push(headPool[idx]);
  }
  picked.push(...moves.slice(moves.length - tailCount));
  return picked;
}

interface PreparedScanGame {
  game: ScoutedGame;
  targetColor: PieceColor;
  playerMovesToScan: Array<{
    ply: number;
    fenBefore: string;
    fenAfter: string;
    phase: 'opening' | 'middlegame' | 'endgame';
  }>;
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

  // Pre-parse and filter valid >=8-ply losses BEFORE slicing to maxGames so short abandons don't waste slots
  const preparedGames: PreparedScanGame[] = [];
  for (const game of params.games) {
    if (preparedGames.length >= maxGames) break;
    if (game.outcome !== 'loss' || !game.pgn) continue;

    const parser = new Chess();
    try {
      parser.loadPgn(game.pgn);
    } catch {
      continue;
    }

    const history = parser.history({ verbose: true });
    if (history.length < 8) continue;

    const headers = parser.getHeaders();
    const startFen = headers.FEN && headers.SetUp === '1' ? headers.FEN : undefined;

    let replay: Chess;
    try {
      replay = startFen ? new Chess(startFen) : new Chess();
    } catch {
      continue;
    }

    const targetColor: PieceColor = game.playerColor;
    const playerMoveSteps: PreparedScanGame['playerMovesToScan'] = [];

    try {
      for (let i = 0; i < history.length; i++) {
        const fenBefore = replay.fen();
        const mv = replay.move(history[i].san);
        if (!mv) break;
        const fenAfter = replay.fen();
        const ply = i + 1;
        if (mv.color === targetColor && ply >= 7) {
          playerMoveSteps.push({
            ply,
            fenBefore,
            fenAfter,
            phase: detectGamePhase(replay, ply),
          });
        }
      }
    } catch {
      continue;
    }

    if (playerMoveSteps.length === 0) continue;
    preparedGames.push({
      game,
      targetColor,
      playerMovesToScan: selectStratifiedMoves(playerMoveSteps, maxPlayerMovesPerGame),
    });
  }

  if (preparedGames.length === 0) {
    throw new Error('Tidak ada kekalahan terbaru dengan PGN valid untuk di-scan Stockfish.');
  }

  const accum = {
    opening: emptyPhaseBucket(),
    middlegame: emptyPhaseBucket(),
    endgame: emptyPhaseBucket(),
  };

  const allWinLosses: number[] = [];
  const scannedGameUrls: string[] = [];
  let gamesScanned = 0;

  for (let gi = 0; gi < preparedGames.length; gi++) {
    if (params.signal?.aborted) {
      throw new Error('SCAN_ABORTED');
    }

    const { game, targetColor, playerMovesToScan } = preparedGames[gi];

    for (let mi = 0; mi < playerMovesToScan.length; mi++) {
      if (params.signal?.aborted) {
        throw new Error('SCAN_ABORTED');
      }

      const step = playerMovesToScan[mi];
      params.onProgress?.({
        gameIndex: gi + 1,
        totalGames: preparedGames.length,
        moveIndex: mi + 1,
        totalMovesInGame: playerMovesToScan.length,
        opponent: game.opponentUsername,
      });

      const beforeAnalysis = await stockfishService.analyzePosition(step.fenBefore, {
        depth: 8,
        multiPv: 1,
        moveTimeMs: 110,
        signal: params.signal,
      });

      if (params.signal?.aborted) {
        throw new Error('SCAN_ABORTED');
      }

      const afterAnalysis = await stockfishService.analyzePosition(step.fenAfter, {
        depth: 8,
        multiPv: 1,
        moveTimeMs: 110,
        signal: params.signal,
      });

      if (params.signal?.aborted) {
        throw new Error('SCAN_ABORTED');
      }

      const beforeScore = beforeAnalysis.score;
      const afterScore = afterAnalysis.score;

      const beforeWin = scoreToSideWinPct(beforeScore, targetColor);
      const afterWin = scoreToSideWinPct(afterScore, targetColor);
      const rawWinLoss = Math.max(0, beforeWin - afterWin);

      // Detect walking into forced mate even from an already losing position
      const oppHadMateBefore =
        beforeScore.mate !== null &&
        ((targetColor === 'w' && beforeScore.mate < 0) ||
          (targetColor === 'b' && beforeScore.mate > 0));
      const oppHasMateAfter =
        afterScore.mate !== null &&
        ((targetColor === 'w' && afterScore.mate < 0) ||
          (targetColor === 'b' && afterScore.mate > 0));
      const allowedMate = !oppHadMateBefore && oppHasMateAfter;
      const winLoss = allowedMate ? Math.max(rawWinLoss, 55) : rawWinLoss;

      allWinLosses.push(winLoss);
      const bucket = accum[step.phase];
      bucket.moves += 1;
      bucket.winLossSum += winLoss;

      if (winLoss > 20 || allowedMate) {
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
